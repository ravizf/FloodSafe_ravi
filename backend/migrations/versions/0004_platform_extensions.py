"""Platform extensions: security, notifications, ingestion, spatial layer.

Additive only. No existing table or column is dropped or rewritten. On
PostgreSQL the migration also attempts to provision optional PostGIS geometry
columns and GiST indexes; when the extension is unavailable it records the
fallback rather than failing.

Revision ID: 0004_platform_extensions
Revises: 0003_integrity_constraints
"""

import sqlalchemy as sa
from alembic import op

revision = "0004_platform_extensions"
down_revision = "0003_integrity_constraints"
branch_labels = None
depends_on = None


def _spatial() -> None:
    connection = op.get_bind()
    if connection.dialect.name != "postgresql":
        return
    try:
        available = bool(
            connection.execute(
                sa.text("SELECT EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'postgis')")
            ).scalar()
        )
    except Exception:
        available = False
    if not available:
        print("PostGIS not available; GeoJSON fallback remains active.")
        return

    statements = [
        "CREATE EXTENSION IF NOT EXISTS postgis",
        "ALTER TABLE flood_zones ADD COLUMN IF NOT EXISTS geom geometry(MultiPolygon, 4326)",
        "ALTER TABLE evacuation_routes ADD COLUMN IF NOT EXISTS geom geometry(LineString, 4326)",
        "ALTER TABLE monitoring_stations ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326)",
        "ALTER TABLE shelters ADD COLUMN IF NOT EXISTS geom geometry(Point, 4326)",
        "CREATE INDEX IF NOT EXISTS ix_flood_zones_geom ON flood_zones USING GIST (geom)",
        "CREATE INDEX IF NOT EXISTS ix_evacuation_routes_geom ON evacuation_routes USING GIST (geom)",
        "CREATE INDEX IF NOT EXISTS ix_monitoring_stations_geom ON monitoring_stations USING GIST (geom)",
        "CREATE INDEX IF NOT EXISTS ix_shelters_geom ON shelters USING GIST (geom)",
        "UPDATE flood_zones SET geom = ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(geometry_geojson::text), 4326)) "
        "WHERE geom IS NULL AND geometry_geojson IS NOT NULL",
        "UPDATE evacuation_routes SET geom = ST_SetSRID(ST_GeomFromGeoJSON(geometry_geojson::text), 4326) "
        "WHERE geom IS NULL AND geometry_geojson IS NOT NULL",
        "UPDATE monitoring_stations SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326) "
        "WHERE geom IS NULL",
        "UPDATE shelters SET geom = ST_SetSRID(ST_MakePoint(longitude, latitude), 4326) WHERE geom IS NULL",
    ]
    for statement in statements:
        try:
            connection.execute(sa.text(statement))
        except Exception as exc:
            print(f"Spatial statement skipped ({exc.__class__.__name__}): {statement.split('(')[0]}")


def upgrade() -> None:
    op.create_table(
        "refresh_tokens",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("family_id", sa.String(64), nullable=False),
        sa.Column("issued_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("replaced_by_hash", sa.String(64), nullable=True),
        sa.Column("user_agent", sa.String(220), nullable=True),
        sa.Column("ip_address", sa.String(64), nullable=True),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_refresh_tokens_user_id", "refresh_tokens", ["user_id"])
    op.create_index("ix_refresh_tokens_token_hash", "refresh_tokens", ["token_hash"], unique=True)
    op.create_index("ix_refresh_tokens_family_id", "refresh_tokens", ["family_id"])
    op.create_index("ix_refresh_user_active", "refresh_tokens", ["user_id", "revoked_at"])
    op.create_index("ix_refresh_family", "refresh_tokens", ["family_id"])

    op.create_table(
        "login_attempts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("username", sa.String(60), nullable=False),
        sa.Column("ip_address", sa.String(64), nullable=True),
        sa.Column("success", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("failure_reason", sa.String(60), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_login_attempts_username", "login_attempts", ["username"])
    op.create_index("ix_login_attempts_created_at", "login_attempts", ["created_at"])
    op.create_index("ix_login_attempt_username_time", "login_attempts", ["username", "created_at"])
    op.create_index("ix_login_attempt_ip_time", "login_attempts", ["ip_address", "created_at"])

    op.create_table(
        "notifications",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("alert_ref", sa.String(80), nullable=False),
        sa.Column(
            "advisory_id",
            sa.Integer(),
            sa.ForeignKey("emergency_advisories.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("channel", sa.String(20), nullable=False),
        sa.Column("recipient", sa.String(320), nullable=False),
        sa.Column("subject", sa.String(260), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("provider", sa.String(60), nullable=False),
        sa.Column("provenance", sa.String(30), nullable=False),
        sa.Column("live_send", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("idempotency_key", sa.String(128), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("max_attempts", sa.Integer(), nullable=False, server_default=sa.text("3")),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("external_id", sa.String(160), nullable=True),
        sa.Column("payload", sa.JSON(), nullable=False),
        sa.Column("created_by", sa.String(120), nullable=True),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_notifications_alert_ref", "notifications", ["alert_ref"])
    op.create_index("ix_notifications_channel", "notifications", ["channel"])
    op.create_index("ix_notifications_status", "notifications", ["status"])
    op.create_index("ix_notifications_created_at", "notifications", ["created_at"])
    op.create_index("ix_notifications_idempotency_key", "notifications", ["idempotency_key"], unique=True)

    op.create_table(
        "notification_deliveries",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "notification_id",
            sa.Integer(),
            sa.ForeignKey("notifications.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("attempt", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("provider", sa.String(60), nullable=False),
        sa.Column("detail", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_delivery_notification", "notification_deliveries", ["notification_id", "created_at"])

    op.create_table(
        "ingest_receipts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "station_id",
            sa.Integer(),
            sa.ForeignKey("monitoring_stations.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("dedup_key", sa.String(64), nullable=False),
        sa.Column("source", sa.String(20), nullable=False),
        sa.Column("source_detail", sa.String(160), nullable=True),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("accepted", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("rejection_reason", sa.String(160), nullable=True),
        sa.Column("reading_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_ingest_receipts_dedup_key", "ingest_receipts", ["dedup_key"], unique=True)
    op.create_index("ix_ingest_receipts_created_at", "ingest_receipts", ["created_at"])
    op.create_index("ix_ingest_station_time", "ingest_receipts", ["station_id", "recorded_at"])

    op.create_table(
        "data_source_runs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("source_id", sa.String(60), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("provenance", sa.String(40), nullable=False),
        sa.Column("records_created", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("latency_ms", sa.Integer(), nullable=True),
        sa.Column("detail", sa.Text(), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_data_source_runs_source_id", "data_source_runs", ["source_id"])
    op.create_index("ix_data_source_runs_started_at", "data_source_runs", ["started_at"])
    op.create_index("ix_source_run_source_time", "data_source_runs", ["source_id", "started_at"])

    _spatial()


def downgrade() -> None:
    op.drop_table("data_source_runs")
    op.drop_table("ingest_receipts")
    op.drop_table("notification_deliveries")
    op.drop_table("notifications")
    op.drop_table("login_attempts")
    op.drop_table("refresh_tokens")
