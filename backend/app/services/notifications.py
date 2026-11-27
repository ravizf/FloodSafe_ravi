"""Notification providers and dispatch policy.

Safety default: **no real emergency message is sent**. Email is written to a
local ``.eml`` outbox and SMS is written to a local JSONL sink. A live SMTP or
Twilio send requires all of:

* ``NOTIFICATION_EMAIL_PROVIDER=smtp`` / ``NOTIFICATION_SMS_PROVIDER=twilio``
* ``NOTIFICATION_LIVE_SEND=true``
* provider credentials (``SMTP_*`` or ``TWILIO_*``) in the environment
* a non-test environment

Additionally, every API dispatch must set ``confirm_live_send=true`` and, when
``NOTIFICATION_TEST_RECIPIENTS`` is configured, may only target those approved
recipients.
"""

from __future__ import annotations

import html
import json
import re
import smtplib
from dataclasses import dataclass
from datetime import datetime, timezone
from email.message import EmailMessage
from pathlib import Path
from typing import Protocol

from app.core.config import settings

DEMO_PREFIX = "[DEMO — NOT AN OFFICIAL EMERGENCY MESSAGE]"
_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]{2,}$")
_PHONE_RE = re.compile(r"^\+?[0-9][0-9\s\-()]{6,19}$")


class NotificationValidationError(ValueError):
    pass


@dataclass(frozen=True)
class DeliveryResult:
    status: str
    provider: str
    detail: str
    external_id: str | None = None
    provenance: str = "SANDBOX"
    live: bool = False


class NotificationProvider(Protocol):
    name: str
    channel: str
    live: bool

    def send(self, *, recipient: str, subject: str, body: str, payload: dict) -> DeliveryResult: ...


def _outbox_dir() -> Path:
    path = Path(settings.notification_outbox_dir)
    if not path.is_absolute():
        path = Path.cwd() / path
    path.mkdir(parents=True, exist_ok=True)
    return path


def _stamp() -> str:
    return datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def validate_recipient(channel: str, recipient: str) -> str:
    cleaned = (recipient or "").strip()
    if channel == "EMAIL" and not _EMAIL_RE.match(cleaned):
        raise NotificationValidationError("Enter a valid email address")
    if channel == "SMS" and not _PHONE_RE.match(cleaned):
        raise NotificationValidationError("Enter a valid phone number in international format")
    return cleaned


class SandboxEmailProvider:
    channel = "EMAIL"
    name = "sandbox-email-outbox"
    live = False

    def send(self, *, recipient: str, subject: str, body: str, payload: dict) -> DeliveryResult:
        message = EmailMessage()
        message["From"] = settings.smtp_from
        message["To"] = recipient
        message["Subject"] = f"{DEMO_PREFIX} {subject}"
        message["X-FloodSafe-Provenance"] = "SANDBOX"
        plain = f"{DEMO_PREFIX}\n\n{body}\n\n-- FloodSafe academic demonstration. Not an official warning."
        message.set_content(plain)
        message.add_alternative(
            "<div style='font-family:sans-serif'>"
            f"<p style='color:#b91c1c;font-weight:700'>{html.escape(DEMO_PREFIX)}</p>"
            f"<p>{html.escape(body).replace(chr(10), '<br/>')}</p>"
            "<p style='color:#64748b;font-size:12px'>FloodSafe academic demonstration. "
            "Not an official emergency warning.</p></div>",
            subtype="html",
        )
        filename = f"email-{_stamp()}-{abs(hash(recipient)) % 100000}.eml"
        path = _outbox_dir() / filename
        path.write_bytes(bytes(message))
        return DeliveryResult(
            status="SENT",
            provider=self.name,
            detail=f"Sandbox email written to {path.name}; no SMTP connection was opened.",
            external_id=filename,
            provenance="SANDBOX",
            live=False,
        )


class SmtpEmailProvider:
    channel = "EMAIL"
    name = "smtp"
    live = True

    def send(self, *, recipient: str, subject: str, body: str, payload: dict) -> DeliveryResult:
        message = EmailMessage()
        message["From"] = settings.smtp_from
        message["To"] = recipient
        message["Subject"] = subject
        message.set_content(body)
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as smtp:
            if settings.smtp_starttls:
                smtp.starttls()
            if settings.smtp_username:
                smtp.login(settings.smtp_username, settings.smtp_password)
            smtp.send_message(message)
        return DeliveryResult(
            status="SENT",
            provider=self.name,
            detail=f"Delivered to SMTP host {settings.smtp_host}:{settings.smtp_port}.",
            provenance="LIVE",
            live=True,
        )


class TwilioSmsProvider:
    """Twilio-compatible SMS transport over the REST Messages API.

    ``TWILIO_BASE_URL`` is configurable so the exact HTTP path can be exercised
    against a local mock; the default is the real Twilio API endpoint.
    """

    channel = "SMS"
    name = "twilio"
    live = True

    def send(self, *, recipient: str, subject: str, body: str, payload: dict) -> DeliveryResult:
        import httpx

        account_sid = settings.twilio_account_sid
        url = (
            f"{settings.twilio_base_url.rstrip('/')}/2010-04-01/Accounts/"
            f"{account_sid}/Messages.json"
        )
        message = body if len(body) <= 1500 else body[:1497] + "..."
        with httpx.Client(timeout=20.0) as client:
            response = client.post(
                url,
                data={
                    "To": recipient,
                    "From": settings.twilio_from_number,
                    "Body": message,
                },
                auth=(account_sid, settings.twilio_auth_token),
            )
        if response.status_code >= 400:
            detail = response.text[:300]
            raise RuntimeError(f"Twilio HTTP {response.status_code}: {detail}")
        payload_json = response.json() if response.content else {}
        return DeliveryResult(
            status="SENT",
            provider=self.name,
            detail=(
                f"Twilio accepted the message for {recipient} "
                f"(status={payload_json.get('status', 'unknown')})."
            ),
            external_id=payload_json.get("sid"),
            provenance="LIVE",
            live=True,
        )


class MockSmsProvider:
    channel = "SMS"
    name = "mock-sms-sink"
    live = False

    def send(self, *, recipient: str, subject: str, body: str, payload: dict) -> DeliveryResult:
        record = {
            "sent_at": datetime.now(timezone.utc).isoformat(),
            "provenance": "SANDBOX",
            "to": recipient,
            "subject": subject,
            "message": f"{DEMO_PREFIX} {body}"[:480],
            "payload": payload,
        }
        path = _outbox_dir() / "sms-sink.jsonl"
        with path.open("a", encoding="utf-8") as handle:
            handle.write(json.dumps(record, ensure_ascii=False) + "\n")
        return DeliveryResult(
            status="SENT",
            provider=self.name,
            detail="Mock SMS written to the local SMS sink; no gateway was contacted.",
            external_id=f"mock-{_stamp()}",
            provenance="SANDBOX",
            live=False,
        )


class ConsoleSmsProvider(MockSmsProvider):
    name = "console-sms-sink"


def ensure_live_dispatch_allowed(recipients: list[str], confirmed: bool) -> None:
    """Enforce explicit confirmation and the optional live-recipient allowlist.

    These checks only apply when live sending is actually enabled. In the
    sandbox (the default, and always in tests) they are no-ops.
    """
    if not settings.notifications_live:
        return
    if not confirmed:
        raise NotificationValidationError(
            "Live delivery is enabled. Repeat the request with "
            "confirm_live_send=true after verifying the recipients."
        )
    allowlist = settings.notification_test_recipient_list
    if allowlist:
        disallowed = [
            recipient
            for recipient in recipients
            if recipient.strip().lower() not in allowlist
        ]
        if disallowed:
            raise NotificationValidationError(
                "Live delivery is restricted to NOTIFICATION_TEST_RECIPIENTS. "
                f"Not allowed: {', '.join(disallowed[:5])}"
            )


def provider_for(channel: str) -> NotificationProvider:
    """Resolve the provider, applying the sandbox-first policy."""
    if channel == "EMAIL":
        smtp_ready = bool(settings.smtp_host and settings.smtp_from)
        if (
            settings.notification_email_provider == "smtp"
            and settings.notifications_live
            and smtp_ready
        ):
            return SmtpEmailProvider()
        return SandboxEmailProvider()
    if channel == "SMS":
        twilio_ready = bool(
            settings.twilio_account_sid
            and settings.twilio_auth_token
            and settings.twilio_from_number
        )
        if (
            settings.notification_sms_provider == "twilio"
            and settings.notifications_live
            and twilio_ready
        ):
            return TwilioSmsProvider()
        if settings.notification_sms_provider == "console":
            return ConsoleSmsProvider()
        return MockSmsProvider()
    raise NotificationValidationError(f"Unsupported notification channel: {channel}")


def provider_status() -> dict:
    email_live_ready = bool(
        settings.notification_email_provider == "smtp"
        and settings.notifications_live
        and settings.smtp_host
        and settings.smtp_from
    )
    twilio_configured = bool(
        settings.twilio_account_sid
        and settings.twilio_auth_token
        and settings.twilio_from_number
    )
    sms_live_ready = bool(
        settings.notification_sms_provider == "twilio"
        and settings.notifications_live
        and twilio_configured
    )
    return {
        "email": {
            "configured_provider": settings.notification_email_provider,
            "effective_provider": provider_for("EMAIL").name,
            "live_ready": email_live_ready,
            "live_send_enabled": settings.notifications_live,
            "smtp_configured": bool(settings.smtp_host),
            "sandbox_outbox": str(_outbox_dir()),
        },
        "sms": {
            "configured_provider": settings.notification_sms_provider,
            "effective_provider": provider_for("SMS").name,
            "live_ready": sms_live_ready,
            "live_send_enabled": settings.notifications_live,
            "twilio_configured": twilio_configured,
            "note": (
                "No SMS gateway credentials are configured. Delivery is mocked locally."
                if not twilio_configured
                else "Twilio credentials are present; live delivery still requires the "
                "explicit opt-in and confirmation."
            ),
        },
        "test_recipient_allowlist": settings.notification_test_recipient_list,
        "policy": (
            "All demonstration sends are sandboxed. Real email or SMS requires an explicit "
            "NOTIFICATION_LIVE_SEND=true opt-in, provider credentials, confirm_live_send=true "
            "on each request, and (when configured) an allowlisted recipient."
        ),
    }
