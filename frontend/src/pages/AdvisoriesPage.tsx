import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCode2,
  Languages,
  Megaphone,
  Plus,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
} from 'lucide-react';
import { useApi } from '@/hooks/useApi';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/services/api';
import {
  Alert,
  Badge,
  Button,
  EmptyState,
  Field,
  Input,
  LoadingPanel,
  Modal,
  PageHeader,
  Panel,
  Select,
  StatCard,
  Tabs,
  Textarea,
} from '@/components/ui';
import { cn } from '@/utils/cn';
import { formatDate, severityColor, statusStyle } from '@/utils/format';
import type { Advisory, FloodZone, NotificationStatus, Page, Severity } from '@/types';

type Filter = 'ALL' | 'ACTIVE' | 'ACKNOWLEDGED' | 'DRAFT' | 'EXPIRED';
type Language = 'en' | 'hi';

const filters: { id: Filter; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'ACTIVE', label: 'Active' },
  { id: 'ACKNOWLEDGED', label: 'Acknowledged' },
  { id: 'DRAFT', label: 'Draft' },
  { id: 'EXPIRED', label: 'Expired' },
];

const severities: Severity[] = ['MINOR', 'MODERATE', 'SEVERE', 'EXTREME'];

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildCapXml(advisory: Advisory): string {
  const sent = new Date(advisory.issued_at).toISOString();
  const expires = advisory.expires_at ? new Date(advisory.expires_at).toISOString() : '';
  const info =
    `<info>\n` +
    `    <language>en-IN</language>\n` +
    `    <category>Met</category>\n` +
    `    <event>Flood</event>\n` +
    `    <urgency>${advisory.severity === 'EXTREME' ? 'Immediate' : 'Expected'}</urgency>\n` +
    `    <severity>${advisory.severity.charAt(0) + advisory.severity.slice(1).toLowerCase()}</severity>\n` +
    `    <certainty>Likely</certainty>\n` +
    `    <headline>${xmlEscape(advisory.headline)}</headline>\n` +
    `    <description>${xmlEscape(advisory.description)}</description>\n` +
    `    <instruction>${xmlEscape(advisory.instruction)}</instruction>\n` +
    (advisory.zone_name ? `    <area>\n      <areaDesc>${xmlEscape(advisory.zone_name)}</areaDesc>\n    </area>\n` : '') +
    `  </info>`;
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<!-- FloodSafe DEMONSTRATION CAP-inspired preview. Not for operational distribution. -->\n` +
    `<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2">\n` +
    `  <identifier>${xmlEscape(advisory.identifier)}</identifier>\n` +
    `  <sender>floodsafe-demo@example.invalid</sender>\n` +
    `  <sent>${sent}</sent>\n` +
    `  <status>${advisory.status === 'ACTIVE' ? 'Actual' : 'Test'}</status>\n` +
    `  <msgType>${advisory.status === 'ACKNOWLEDGED' ? 'Update' : 'Alert'}</msgType>\n` +
    `  <scope>Public</scope>\n` +
    (expires ? `  <expires>${expires}</expires>\n` : '') +
    `  ${info}\n` +
    `</alert>`
  );
}

export function AdvisoriesPage() {
  const { user, openLogin } = useAuth();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [language, setLanguage] = useState<Language>('en');
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<Advisory | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const { data, loading, error, reload } = useApi<Page<Advisory>>('/advisories');
  const { data: zones } = useApi<Page<FloodZone>>('/flood-zones');
  const { data: notificationStatus, reload: reloadNotifications } = useApi<NotificationStatus>('/notifications/status');

  const [notifyRecipient, setNotifyRecipient] = useState('duty.officer@example.org');
  const [notifyChannel, setNotifyChannel] = useState<'EMAIL' | 'SMS'>('EMAIL');

  const [form, setForm] = useState({
    zone_id: '',
    severity: 'MODERATE' as Severity,
    headline: '',
    description: '',
    instruction: '',
    headline_hi: '',
    description_hi: '',
    instruction_hi: '',
    status: 'ACTIVE',
  });

  const canWrite = user?.appRole === 'ADMINISTRATOR' || user?.appRole === 'EMERGENCY_AUTHORITY';

  const items = data?.items ?? [];
  const counts = useMemo(() => {
    const map: Record<Filter, number> = { ALL: items.length, ACTIVE: 0, ACKNOWLEDGED: 0, DRAFT: 0, EXPIRED: 0 };
    items.forEach((item) => {
      if (item.status in map) map[item.status as Filter] += 1;
    });
    return map;
  }, [items]);

  const visible = filter === 'ALL' ? items : items.filter((item) => item.status === filter);
  const xml = selected ? buildCapXml(selected) : '';

  const requireWriter = (): boolean => {
    if (canWrite) return true;
    if (!user) openLogin();
    else setNotice({ tone: 'error', text: 'Publishing legacy PostgreSQL advisories requires an administrator or emergency authority.' });
    return false;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!requireWriter()) return;
    setBusy('create');
    setNotice(null);
    try {
      await api.post<Advisory>('/advisories', {
        ...form,
        zone_id: form.zone_id ? Number(form.zone_id) : null,
        headline_hi: form.headline_hi || null,
        description_hi: form.description_hi || null,
        instruction_hi: form.instruction_hi || null,
      });
      setCreateOpen(false);
      setForm({
        zone_id: '',
        severity: 'MODERATE',
        headline: '',
        description: '',
        instruction: '',
        headline_hi: '',
        description_hi: '',
        instruction_hi: '',
        status: 'ACTIVE',
      });
      await reload();
      setNotice({ tone: 'success', text: 'Demonstration advisory issued and labelled DEMO.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Could not publish advisory' });
    } finally {
      setBusy(null);
    }
  };

  const acknowledge = async (advisory: Advisory) => {
    setBusy(`ack-${advisory.id}`);
    setNotice(null);
    try {
      await api.post(`/advisories/${advisory.id}/acknowledge`, {});
      await reload();
      setNotice({ tone: 'success', text: `Advisory ${advisory.identifier} acknowledged.` });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Could not acknowledge advisory' });
    } finally {
      setBusy(null);
    }
  };

  const dispatchDemo = async (advisory: Advisory) => {
    if (!requireWriter()) return;
    setBusy(`notify-${advisory.id}`);
    setNotice(null);
    try {
      const result = await api.post<{ created: number; duplicates: number; results: { status: string }[] }>(
        `/notifications/advisories/${advisory.id}/dispatch`,
        { channels: [notifyChannel], recipients: [notifyRecipient] },
      );
      await reloadNotifications();
      const rejected = result.results.filter((item) => item.status === 'REJECTED').length;
      if (rejected > 0) {
        setNotice({ tone: 'error', text: `Sandbox dispatch rejected ${rejected} recipient. Check the address format.` });
        return;
      }
      setNotice({
        tone: 'success',
        text: `Sandbox ${notifyChannel} dispatch for ${advisory.identifier}: ${result.created} created, ${result.duplicates} duplicate. No live gateway was contacted.`,
      });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Sandbox dispatch failed' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Public warning / CAP-inspired demonstration"
        title="CAP advisory centre"
        description="Compose bilingual demonstration advisories, acknowledge public messages, inspect a CAP-inspired XML preview and exercise a sandbox notification pipeline. No live alerting gateway is connected."
        actions={
          <>
            <Badge tone="SIMULATED" dot>Demo messages</Badge>
            <Button size="sm" variant="outline" icon={RefreshCw} onClick={() => void reload()}>Refresh</Button>
            {(!user || canWrite) && (
              <Button size="sm" icon={Plus} onClick={() => (requireWriter() ? setCreateOpen(true) : undefined)}>New advisory</Button>
            )}
          </>
        }
      />

      <Alert tone="warning">
        <strong>Demonstration channel only.</strong> Advisories are stored in FloodSafe and marked <code className="font-mono">is_demo=true</code>. Email is written
        to a local sandbox outbox and SMS to a mock sink; no live provider is contacted. These messages must never be treated as official government warnings.
      </Alert>
      {notice && <Alert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Alert>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Active advisories" value={counts.ACTIVE} icon={Megaphone} tone="red" detail={`${items.length} messages in history`} />
        <StatCard label="Acknowledged" value={counts.ACKNOWLEDGED} icon={CheckCircle2} tone="green" detail="Public acknowledgement recorded" />
        <StatCard label="Drafts" value={counts.DRAFT} icon={FileCode2} tone="blue" detail="Not yet published" />
        <StatCard label="Bilingual coverage" value={items.filter((item) => item.headline_hi).length} icon={Languages} tone="violet" detail="English + Hindi fields present" />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs tabs={filters.map((item) => ({ ...item, count: counts[item.id] }))} value={filter} onChange={setFilter} />
        <div className="flex items-center gap-1 rounded-lg border border-white/[0.07] bg-navy-900/60 p-1">
          {(['en', 'hi'] as Language[]).map((code) => (
            <button
              key={code}
              type="button"
              onClick={() => setLanguage(code)}
              aria-pressed={language === code}
              className={cn(
                'rounded-md px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider transition',
                language === code ? 'bg-cyan-500/15 text-cyan-300' : 'text-slate-400 hover:text-slate-200',
              )}
            >
              {code === 'en' ? 'English' : 'हिन्दी'}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
        <Panel title="Advisory feed" subtitle="Newest first · demonstration provenance" noPadding>
          {loading ? (
            <LoadingPanel label="Loading advisories" />
          ) : error ? (
            <EmptyState title="Advisory feed unavailable" detail={error} icon={AlertTriangle} />
          ) : visible.length === 0 ? (
            <EmptyState title="No advisories in this filter" detail="Issue a demonstration advisory or change the filter." icon={Megaphone} />
          ) : (
            <div className="divide-y divide-white/[0.05]">
              {visible.map((advisory) => {
                const headline = language === 'hi' && advisory.headline_hi ? advisory.headline_hi : advisory.headline;
                const description = language === 'hi' && advisory.description_hi ? advisory.description_hi : advisory.description;
                const instruction = language === 'hi' && advisory.instruction_hi ? advisory.instruction_hi : advisory.instruction;
                return (
                  <article key={advisory.id} className="p-4 sm:p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className={severityColor[advisory.severity]}>{advisory.severity}</Badge>
                      <Badge tone={advisory.status}>{advisory.status}</Badge>
                      {advisory.is_demo && <Badge tone="SIMULATED">DEMO</Badge>}
                      <span className="font-mono text-[9px] text-slate-500">{advisory.identifier}</span>
                    </div>
                    <h3 className="mt-2 text-sm font-semibold leading-snug text-white">{headline}</h3>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">{description}</p>
                    <div className="mt-2 rounded-lg border border-orange-500/15 bg-orange-500/[0.04] px-3 py-2">
                      <p className="text-[9px] font-semibold uppercase tracking-wider text-orange-400">Instruction</p>
                      <p className="mt-0.5 text-[10px] leading-relaxed text-orange-100/80">{instruction}</p>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="flex flex-wrap items-center gap-2 text-[9px] text-slate-500">
                        <Clock size={10} />
                        Issued {formatDate(advisory.issued_at)}
                        {advisory.zone_name && <span>· {advisory.zone_name}</span>}
                        {advisory.issued_by && <span>· {advisory.issued_by}</span>}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button size="sm" variant="ghost" icon={FileCode2} onClick={() => setSelected(advisory)}>CAP XML</Button>
                        {canWrite && (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={Send}
                            loading={busy === `notify-${advisory.id}`}
                            onClick={() => void dispatchDemo(advisory)}
                            title="Dispatch through the local sandbox, not a live gateway"
                          >
                            Sandbox send
                          </Button>
                        )}
                        {advisory.status === 'ACTIVE' ? (
                          <Button
                            size="sm"
                            variant="outline"
                            icon={CheckCircle2}
                            loading={busy === `ack-${advisory.id}`}
                            onClick={() => void acknowledge(advisory)}
                          >
                            Acknowledge
                          </Button>
                        ) : (
                          <span className={cn('rounded-md px-2 py-1 text-[9px] ring-1 ring-inset', statusStyle[advisory.status])}>
                            {advisory.acknowledged_by ? `Ack: ${advisory.acknowledged_by}` : advisory.status}
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </Panel>

        <div className="space-y-4">
          <Panel title="CAP preview" subtitle={selected ? selected.identifier : 'Select an advisory to inspect'}>
            {selected ? (
              <>
                <pre className="max-h-[360px] overflow-auto rounded-lg border border-white/[0.07] bg-navy-950/80 p-3 font-mono text-[9px] leading-relaxed text-slate-300">
                  {xml}
                </pre>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[9px] text-slate-500">CAP 1.2-inspired · not validated for distribution</span>
                  <Button size="sm" variant="ghost" onClick={() => setSelected(null)}>Close</Button>
                </div>
              </>
            ) : (
              <EmptyState title="No advisory selected" detail="Open any advisory's CAP XML preview to see how a standards-aligned payload could be structured." icon={FileCode2} />
            )}
          </Panel>

          <Panel title="Notification sandbox" subtitle="Sandbox-first delivery with an audited outbox">
            <div className="space-y-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-2">
                  <p className="text-[8px] uppercase tracking-wider text-slate-500">Email provider</p>
                  <p className="mt-0.5 font-mono text-[10px] text-slate-200">
                    {notificationStatus?.providers?.email?.effective_provider ?? 'sandbox-email-outbox'}
                  </p>
                  <p className="text-[9px] text-slate-500">
                    {notificationStatus?.providers?.email?.live_ready ? 'Live SMTP ready' : 'Sandbox only'}
                  </p>
                </div>
                <div className="rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-2">
                  <p className="text-[8px] uppercase tracking-wider text-slate-500">SMS provider</p>
                  <p className="mt-0.5 font-mono text-[10px] text-slate-200">
                    {notificationStatus?.providers?.sms?.effective_provider ?? 'mock-sms-sink'}
                  </p>
                  <p className="text-[9px] text-slate-500">No live gateway</p>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-[1fr_120px]">
                <Field label="Demo recipient">
                  <Input
                    value={notifyRecipient}
                    onChange={(event) => setNotifyRecipient(event.target.value)}
                    placeholder={notifyChannel === 'EMAIL' ? 'duty.officer@example.org' : '+911234567890'}
                  />
                </Field>
                <Field label="Channel">
                  <Select value={notifyChannel} onChange={(event) => setNotifyChannel(event.target.value as 'EMAIL' | 'SMS')}>
                    <option value="EMAIL">Email</option>
                    <option value="SMS">SMS</option>
                  </Select>
                </Field>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2">
                <span className="text-[9px] text-slate-500">
                  {notificationStatus?.total ?? 0} sandbox notification{(notificationStatus?.total ?? 0) === 1 ? '' : 's'} recorded
                </span>
                <Badge tone={notificationStatus?.live_send_enabled ? 'ACTIVE' : 'SANDBOX'}>
                  {notificationStatus?.live_send_enabled ? 'Live send enabled' : 'Sandbox mode'}
                </Badge>
              </div>
              <p className="text-[9px] leading-relaxed text-slate-500">
                Use <span className="text-slate-300">Sandbox send</span> on any advisory. Each attempt is recorded in the delivery audit and the email is written
                to a local <code className="font-mono">.eml</code> outbox. Repeating the same advisory and recipient is idempotent.
              </p>
            </div>
          </Panel>

          <Panel title="Channel status" subtitle="Honest integration state">
            <div className="space-y-2">
              {[
                { label: 'In-app advisory store', status: 'IMPLEMENTED', detail: 'PostgreSQL-backed, role protected' },
                { label: 'Bilingual message fields', status: 'IMPLEMENTED', detail: 'English and Hindi content' },
                { label: 'Email sandbox outbox', status: 'SANDBOX', detail: 'Local .eml files with delivery audit' },
                { label: 'SMS mock sink', status: 'SANDBOX', detail: 'Local JSONL sink, no gateway' },
                { label: 'CAP XML preview', status: 'SIMULATED', detail: 'Generated locally in the browser' },
                { label: 'Live cell broadcast', status: 'NOT CONFIGURED', detail: 'No authority gateway configured' },
              ].map((channel) => (
                <div key={channel.label} className="flex items-start justify-between gap-2 rounded-lg border border-white/[0.05] bg-white/[0.015] px-2.5 py-2">
                  <div>
                    <p className="text-[10px] font-medium text-slate-200">{channel.label}</p>
                    <p className="text-[9px] text-slate-500">{channel.detail}</p>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 rounded px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wider ring-1 ring-inset',
                      channel.status === 'IMPLEMENTED'
                        ? 'bg-green-500/10 text-green-400 ring-green-500/30'
                        : channel.status === 'SANDBOX' || channel.status === 'SIMULATED'
                          ? 'bg-violet-500/10 text-violet-300 ring-violet-500/30'
                          : 'bg-orange-500/10 text-orange-400 ring-orange-500/30',
                    )}
                  >
                    {channel.status}
                  </span>
                </div>
              ))}
            </div>
          </Panel>

          {!user && (
            <Alert tone="info">
              Sign in as a responder to publish advisories. Public viewers may still acknowledge active advisories.
            </Alert>
          )}
        </div>
      </div>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Publish demonstration advisory"
        subtitle="Stored in the FloodSafe database and clearly labelled DEMO. No external distribution occurs."
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button form="advisory-form" type="submit" loading={busy === 'create'} icon={Radio}>Publish advisory</Button>
          </>
        }
      >
        <form id="advisory-form" onSubmit={submit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Severity" required>
              <Select value={form.severity} onChange={(event) => setForm({ ...form, severity: event.target.value as Severity })}>
                {severities.map((severity) => <option key={severity} value={severity}>{severity}</option>)}
              </Select>
            </Field>
            <Field label="Zone">
              <Select value={form.zone_id} onChange={(event) => setForm({ ...form, zone_id: event.target.value })}>
                <option value="">City-wide</option>
                {zones?.items.map((zone) => <option key={zone.id} value={zone.id}>{zone.code} · {zone.name}</option>)}
              </Select>
            </Field>
            <Field label="Status" required>
              <Select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
                <option value="ACTIVE">ACTIVE</option>
                <option value="DRAFT">DRAFT</option>
              </Select>
            </Field>
          </div>

          <div className="rounded-lg border border-white/[0.06] p-3">
            <p className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-400"><Languages size={12} /> English</p>
            <div className="space-y-3">
              <Field label="Headline" required>
                <Input required minLength={4} maxLength={220} value={form.headline} onChange={(event) => setForm({ ...form, headline: event.target.value })} placeholder="Flood watch for low-lying wards" />
              </Field>
              <Field label="Description" required>
                <Textarea required minLength={10} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="What is happening, where and when…" />
              </Field>
              <Field label="Instruction" required>
                <Textarea required minLength={10} value={form.instruction} onChange={(event) => setForm({ ...form, instruction: event.target.value })} placeholder="What residents should do now…" />
              </Field>
            </div>
          </div>

          <div className="rounded-lg border border-white/[0.06] p-3">
            <p className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-violet-400"><Languages size={12} /> हिन्दी (optional)</p>
            <div className="space-y-3">
              <Field label="Headline (Hindi)"><Input maxLength={260} value={form.headline_hi} onChange={(event) => setForm({ ...form, headline_hi: event.target.value })} /></Field>
              <Field label="Description (Hindi)"><Textarea value={form.description_hi} onChange={(event) => setForm({ ...form, description_hi: event.target.value })} /></Field>
              <Field label="Instruction (Hindi)"><Textarea value={form.instruction_hi} onChange={(event) => setForm({ ...form, instruction_hi: event.target.value })} /></Field>
            </div>
          </div>

          {!canWrite && (
            <Alert tone="warning">
              <ShieldAlert size={13} className="inline" /> Sign in as an administrator or emergency authority to publish legacy advisories.
            </Alert>
          )}
        </form>
      </Modal>
    </div>
  );
}
