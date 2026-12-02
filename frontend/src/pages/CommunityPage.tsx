import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Droplets,
  Info,
  MapPin,
  Megaphone,
  Send,
  ShieldCheck,
  Users,
  XCircle,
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
import { formatDate, formatNumber, timeAgo } from '@/utils/format';
import type { CitizenReport, FloodZone, Page } from '@/types';

type Filter = 'ALL' | 'UNVERIFIED' | 'VERIFIED' | 'REJECTED';

const filters: { id: Filter; label: string }[] = [
  { id: 'ALL', label: 'All reports' },
  { id: 'UNVERIFIED', label: 'Unverified' },
  { id: 'VERIFIED', label: 'Verified' },
  { id: 'REJECTED', label: 'Rejected' },
];

const guidance = [
  {
    title: 'Before water rises',
    items: ['Move valuables and documents above expected water level.', 'Charge phones and keep a torch ready.', 'Identify the nearest open shelter on the tactical map.'],
  },
  {
    title: 'During flooding',
    items: ['Never walk or drive through moving water.', 'Avoid underpasses, basements and riverbanks.', 'Follow official instructions over app content.'],
  },
  {
    title: 'After the water recedes',
    items: ['Avoid contaminated water and downed power lines.', 'Report damaged roads and blocked drains.', 'Check on neighbours who may need help.'],
  },
];

export function CommunityPage() {
  const { user, openLogin } = useAuth();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [reviewing, setReviewing] = useState<CitizenReport | null>(null);
  const [reviewForm, setReviewForm] = useState({ status: 'VERIFIED', review_note: '' });

  const { data, loading, error, reload } = useApi<Page<CitizenReport>>('/citizen-reports');
  const { data: zones } = useApi<Page<FloodZone>>('/flood-zones');

  const [form, setForm] = useState({
    reporter_alias: 'Anonymous citizen',
    location_text: '',
    latitude: '21.1458',
    longitude: '79.0882',
    water_depth_cm: '25',
    description: '',
    zone_id: '',
  });

  const items = data?.items ?? [];
  const counts = useMemo(() => {
    const map: Record<Filter, number> = { ALL: items.length, UNVERIFIED: 0, VERIFIED: 0, REJECTED: 0 };
    items.forEach((item) => {
      if (item.status in map) map[item.status as Filter] += 1;
    });
    return map;
  }, [items]);

  const visible = filter === 'ALL' ? items : items.filter((item) => item.status === filter);
  const canReview = user?.appRole === 'ADMINISTRATOR' || user?.appRole === 'EMERGENCY_AUTHORITY';

  const selectZone = (zoneId: string) => {
    const zone = zones?.items.find((item) => String(item.id) === zoneId);
    setForm((prev) => ({
      ...prev,
      zone_id: zoneId,
      ...(zone ? { latitude: String(zone.centroid_lat), longitude: String(zone.centroid_lon), location_text: prev.location_text || zone.name } : {}),
    }));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy('create');
    setNotice(null);
    try {
      await api.post<CitizenReport>('/citizen-reports', {
        ...form,
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
        water_depth_cm: Number(form.water_depth_cm),
        zone_id: form.zone_id ? Number(form.zone_id) : null,
      });
      setForm({
        reporter_alias: 'Anonymous citizen',
        location_text: '',
        latitude: '21.1458',
        longitude: '79.0882',
        water_depth_cm: '25',
        description: '',
        zone_id: '',
      });
      await reload();
      setNotice({ tone: 'success', text: 'Report submitted as UNVERIFIED. A responder can review it in the queue.' });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Could not submit report' });
    } finally {
      setBusy(null);
    }
  };

  const openReview = (report: CitizenReport, status: 'VERIFIED' | 'REJECTED') => {
    if (!user) {
      openLogin();
      return;
    }
    if (!canReview) {
      setNotice({ tone: 'error', text: 'Reviewing community reports requires an administrator or emergency authority.' });
      return;
    }
    setReviewForm({ status, review_note: '' });
    setReviewing(report);
  };

  const submitReview = async (event: FormEvent) => {
    event.preventDefault();
    if (!reviewing) return;
    setBusy(`review-${reviewing.id}`);
    setNotice(null);
    try {
      await api.patch(`/citizen-reports/${reviewing.id}`, reviewForm);
      setReviewing(null);
      await reload();
      setNotice({ tone: 'success', text: `Report #${reviewing.id} marked ${reviewForm.status}.` });
    } catch (err) {
      setNotice({ tone: 'error', text: err instanceof Error ? err.message : 'Could not review report' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        eyebrow="Public participation / community reporting"
        title="Community safety"
        description="Collect localised waterlogging observations, triage them through a verification workflow and share preparedness guidance. Reports are community-sourced and never automatically treated as verified."
        actions={<Badge tone="SIMULATED" dot>Community demonstration data</Badge>}
      />

      {notice && <Alert tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Alert>}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Reports received" value={counts.ALL} icon={Users} tone="cyan" detail="All community submissions" />
        <StatCard label="Awaiting review" value={counts.UNVERIFIED} icon={ClipboardList} tone="orange" detail="In the verification queue" />
        <StatCard label="Verified" value={counts.VERIFIED} icon={CheckCircle2} tone="green" detail="Corroborated by operators" />
        <StatCard label="Rejected" value={counts.REJECTED} icon={XCircle} tone="red" detail="Closed as invalid or duplicate" />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_1.35fr]">
        <div className="space-y-4">
          <Panel title="Submit a waterlogging report" subtitle="Open to the public · stored as UNVERIFIED">
            <form onSubmit={submit} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Display alias" hint="Do not enter personal data in this demo.">
                  <Input maxLength={80} value={form.reporter_alias} onChange={(event) => setForm({ ...form, reporter_alias: event.target.value })} />
                </Field>
                <Field label="Water depth (cm)" required>
                  <Input type="number" required min="0" max="1000" value={form.water_depth_cm} onChange={(event) => setForm({ ...form, water_depth_cm: event.target.value })} />
                </Field>
              </div>

              <Field label="Zone">
                <Select value={form.zone_id} onChange={(event) => selectZone(event.target.value)}>
                  <option value="">Select a zone (optional)</option>
                  {zones?.items.map((zone) => <option key={zone.id} value={zone.id}>{zone.code} · {zone.name}</option>)}
                </Select>
              </Field>

              <Field label="Location description" required hint="Use a landmark or street name. Coordinates default to the selected zone centroid.">
                <Input required minLength={3} maxLength={220} value={form.location_text} onChange={(event) => setForm({ ...form, location_text: event.target.value })} placeholder="e.g. Near Sitabuldi main market underpass" />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Latitude" required>
                  <Input type="number" required step="0.0001" min="-90" max="90" value={form.latitude} onChange={(event) => setForm({ ...form, latitude: event.target.value })} />
                </Field>
                <Field label="Longitude" required>
                  <Input type="number" required step="0.0001" min="-180" max="180" value={form.longitude} onChange={(event) => setForm({ ...form, longitude: event.target.value })} />
                </Field>
              </div>

              <Field label="Description" required hint="Minimum 10 characters. Describe what you can see, not assumptions.">
                <Textarea required minLength={10} maxLength={2000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Water is…" />
              </Field>

              <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                <p className="flex items-center gap-1.5 text-[9px] text-slate-500"><Info size={10} /> Never submit emergency requests here.</p>
                <Button type="submit" loading={busy === 'create'} icon={Send}>Submit report</Button>
              </div>
            </form>
          </Panel>

          <Panel title="Emergency contacts" subtitle="Demonstration placeholders">
            <div className="space-y-2">
              {[
                { label: 'National emergency', value: '112', detail: 'Police, fire and ambulance' },
                { label: 'Municipal flood control room', value: 'DEMO-1077', detail: 'Placeholder demonstration number' },
                { label: 'District disaster management', value: 'DEMO-1070', detail: 'Placeholder demonstration number' },
              ].map((contact) => (
                <div key={contact.label} className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.05] bg-white/[0.015] px-3 py-2">
                  <div>
                    <p className="text-[10px] font-medium text-slate-200">{contact.label}</p>
                    <p className="text-[9px] text-slate-500">{contact.detail}</p>
                  </div>
                  <span className="font-mono text-xs text-cyan-300">{contact.value}</span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[9px] leading-relaxed text-slate-500">
              Only 112 reflects a general public emergency number. All other numbers on this page are clearly-marked placeholders.
            </p>
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel
            title="Community report queue"
            subtitle={user && canReview ? 'Verify or reject submissions' : 'Sign in as responder to review'}
            action={<Tabs tabs={filters.map((item) => ({ ...item, count: counts[item.id] }))} value={filter} onChange={setFilter} className="hidden sm:flex" />}
            noPadding
          >
            {loading ? (
              <LoadingPanel label="Loading community reports" />
            ) : error ? (
              <EmptyState title="Report queue unavailable" detail={error} icon={AlertTriangle} />
            ) : visible.length === 0 ? (
              <EmptyState title="No reports in this filter" detail="Community submissions will appear here for review." icon={Users} />
            ) : (
              <div className="divide-y divide-white/[0.05]">
                {visible.map((report) => (
                  <div key={report.id} className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[10px] text-slate-500">CR-{String(report.id).padStart(3, '0')}</span>
                          <Badge tone={report.status}>{report.status}</Badge>
                          <Badge>{formatNumber(report.water_depth_cm, 0)} cm</Badge>
                          {report.zone_name && <span className="text-[9px] text-slate-500">{report.zone_name}</span>}
                        </div>
                        <h3 className="mt-1 flex items-center gap-1.5 text-[12px] font-medium text-slate-200">
                          <MapPin size={11} className="text-cyan-400" />
                          {report.location_text}
                        </h3>
                        <p className="mt-1 text-[10px] leading-relaxed text-slate-400">{report.description}</p>
                        <p className="mt-1 text-[9px] text-slate-500">
                          {report.reporter_alias} · {timeAgo(report.created_at)} · {formatDate(report.created_at)}
                          {report.reviewed_by && ` · reviewed by ${report.reviewed_by}`}
                        </p>
                        {report.review_note && <p className="mt-1 text-[9px] italic text-slate-500">“{report.review_note}”</p>}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {report.status === 'UNVERIFIED' ? (
                          canReview || !user ? (
                            <>
                              <Button size="sm" variant="outline" icon={CheckCircle2} onClick={() => openReview(report, 'VERIFIED')}>Verify</Button>
                              <Button size="sm" variant="danger" icon={XCircle} onClick={() => openReview(report, 'REJECTED')}>Reject</Button>
                            </>
                          ) : (
                            <span className="rounded-md border border-white/10 px-2 py-1 text-[9px] text-slate-500">Awaiting responder review</span>
                          )
                        ) : (
                          <span className="flex items-center gap-1 text-[9px] text-slate-500">
                            {report.status === 'VERIFIED' ? <CheckCircle2 size={11} className="text-green-400" /> : <XCircle size={11} className="text-red-400" />}
                            {report.status === 'VERIFIED' ? 'Verified' : 'Rejected'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Household preparedness" subtitle="General guidance · not a substitute for official instructions">
            <div className="grid gap-3 sm:grid-cols-3">
              {guidance.map((group) => (
                <div key={group.title} className="rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
                  <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-cyan-400">
                    <ShieldCheck size={12} /> {group.title}
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {group.items.map((item) => (
                      <li key={item} className="flex items-start gap-1.5 text-[9px] leading-relaxed text-slate-400">
                        <Droplets size={9} className="mt-0.5 shrink-0 text-slate-600" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-cyan-500/20 bg-cyan-500/[0.04] px-3 py-2">
              <Megaphone size={12} className="mt-0.5 shrink-0 text-cyan-400" />
              <p className="text-[9px] leading-relaxed text-cyan-100/70">
                In a real emergency, always follow municipal and district authority instructions. FloodSafe verification status reflects demonstration
                moderation only.
              </p>
            </div>
          </Panel>
        </div>
      </div>

      <Modal
        open={Boolean(reviewing)}
        onClose={() => setReviewing(null)}
        title={`Review report #${reviewing?.id ?? ''}`}
        subtitle="Record a moderation decision. The review is attributed to your signed-in account."
        footer={
          <>
            <Button variant="ghost" onClick={() => setReviewing(null)}>Cancel</Button>
            <Button
              form="review-form"
              type="submit"
              variant={reviewForm.status === 'REJECTED' ? 'danger' : 'primary'}
              loading={busy === `review-${reviewing?.id}`}
            >
              Confirm {reviewForm.status.toLowerCase()}
            </Button>
          </>
        }
      >
        <form id="review-form" onSubmit={submitReview} className="space-y-3">
          <div className="rounded-lg border border-white/[0.06] bg-white/[0.015] p-3">
            <p className="text-[10px] font-medium text-slate-200">{reviewing?.location_text}</p>
            <p className="mt-1 text-[10px] text-slate-400">{reviewing?.description}</p>
            <p className="mt-1 text-[9px] text-slate-500">Reported depth: {formatNumber(reviewing?.water_depth_cm, 0)} cm</p>
          </div>
          <Field label="Decision" required>
            <Select value={reviewForm.status} onChange={(event) => setReviewForm({ ...reviewForm, status: event.target.value })}>
              <option value="VERIFIED">VERIFIED</option>
              <option value="REJECTED">REJECTED</option>
            </Select>
          </Field>
          <Field label="Review note" hint="Optional. Do not include personal information.">
            <Textarea maxLength={500} value={reviewForm.review_note} onChange={(event) => setReviewForm({ ...reviewForm, review_note: event.target.value })} placeholder="Corroborated with sensor data and field team…" />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
