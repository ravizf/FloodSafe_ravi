import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiV2, ApiError } from '@/services/api';
import { useAuth } from '@/hooks/useAuth';
import { Alert, Button, Field, Input, Select, Textarea } from '@/components/ui';
import type { AppRole } from '@/types';

type AlertRecord = { _id: string; title: string; description: string; severity: string; affectedArea: string; status: string; expiresAt?: string | null };
type IncidentRecord = { _id: string; incidentId: string; incidentType: string; location: string; description: string; severity: string; status: string; assignedTeamId?: string | null };
type TeamRecord = { _id: string; teamId: string; name: string; assignedRegion: string; availability: 'AVAILABLE' | 'BUSY' | 'OFFLINE'; currentAssignment?: string | null };
type List<T> = { items: T[]; total: number };

const managers: AppRole[] = ['ADMINISTRATOR', 'EMERGENCY_AUTHORITY'];
const incidentManagers: AppRole[] = [...managers, 'FIELD_RESPONDER'];

export function OperationsV2Panel() {
  const { user, openLogin } = useAuth();
  const role = user?.appRole;
  const canManageAlerts = Boolean(role && managers.includes(role));
  const canManageIncidents = Boolean(role && incidentManagers.includes(role));
  const canManageTeams = canManageAlerts;
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [teams, setTeams] = useState<TeamRecord[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [report, setReport] = useState({ incidentId: '', incidentType: 'FLOODING', location: '', latitude: '', longitude: '', description: '', severity: 'MODERATE' });
  const [question, setQuestion] = useState('');
  const [guidance, setGuidance] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [alertPage, teamPage] = await Promise.all([
        apiV2.get<List<AlertRecord>>('/alerts?limit=20'),
        apiV2.get<List<TeamRecord>>('/teams?limit=50'),
      ]);
      setAlerts(alertPage.items);
      setTeams(teamPage.items);
      if (user) {
        const incidentPage = await apiV2.get<List<IncidentRecord>>('/incidents?limit=50');
        setIncidents(incidentPage.items);
      } else setIncidents([]);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not load Express operations data.');
    }
  }, [user]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const update = () => { void load(); };
    window.addEventListener('floodsafe:realtime', update);
    return () => window.removeEventListener('floodsafe:realtime', update);
  }, [load]);

  const action = async (task: () => Promise<unknown>, success: string) => {
    setBusy(true); setError(''); setMessage('');
    try { await task(); setMessage(success); await load(); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : 'The operation could not be completed.'); }
    finally { setBusy(false); }
  };

  const submitReport = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) { openLogin(); return; }
    await action(() => apiV2.post('/incidents', {
      incidentId: report.incidentId, incidentType: report.incidentType, location: report.location,
      coordinates: { latitude: Number(report.latitude), longitude: Number(report.longitude) },
      description: report.description, severity: report.severity,
    }), 'Incident report submitted. Reporter identity is taken from your account.');
  };

  const askGuidance = async (event: FormEvent) => {
    event.preventDefault();
    if (!user) { openLogin(); return; }
    await action(async () => {
      const result = await apiV2.post<{ item: { output: { guidance: string; immediateActions: string[]; emergencyNotice: string }; advisoryOnly: true; humanReviewRequired: true } }>('/ai/safety-guidance', { question });
      setGuidance(`${result.item.output.guidance}\n\n${result.item.output.immediateActions.map((step) => `• ${step}`).join('\n')}\n\n${result.item.output.emergencyNotice}\n\nHuman review required.`);
    }, 'Guidance is advisory and must be checked with local authorities.');
  };

  return <section className="mt-8 space-y-4" aria-labelledby="express-operations-title">
    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/[0.06] pb-3">
      <div><p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-cyan-400">FloodSafe 2.0 · Express</p><h2 id="express-operations-title" className="mt-1 text-lg font-semibold text-white">Live alerts and operations</h2><p className="mt-1 text-xs text-slate-400">MongoDB operational records, protected by the central Express role policy.</p></div>
      <Button variant="secondary" onClick={() => void load()} disabled={busy}>Refresh</Button>
    </div>
    {error && <Alert tone="error">{error}</Alert>}{message && <Alert tone="success">{message}</Alert>}

    <div className="grid gap-4 xl:grid-cols-2">
      <div className="rounded-xl border border-white/[0.07] bg-navy-900/60 p-4">
        <h3 className="text-sm font-semibold text-white">Public flood alerts</h3>
        <div className="mt-3 space-y-2">{alerts.length ? alerts.map((item) => <article key={item._id} className="rounded-lg border border-white/[0.06] p-3">
          <div className="flex flex-wrap justify-between gap-2"><strong className="text-xs text-slate-100">{item.title}</strong><span className="text-[10px] text-cyan-300">{item.severity} · {item.status}</span></div>
          <p className="mt-1 text-xs text-slate-400">{item.affectedArea} — {item.description}</p>
          {canManageAlerts && item.status === 'ACTIVE' && <div className="mt-2 flex gap-2"><Button size="sm" variant="secondary" disabled={busy} onClick={() => void action(() => apiV2.patch(`/alerts/${item._id}/status`, { status: 'RESOLVED' }), 'Alert marked resolved.')}>Resolve</Button><Button size="sm" variant="ghost" disabled={busy} onClick={() => void action(() => apiV2.patch(`/alerts/${item._id}/status`, { status: 'CANCELLED' }), 'Alert cancelled.')}>Cancel</Button></div>}
        </article>) : <p className="py-4 text-xs text-slate-500">No public active alerts.</p>}</div>
        {canManageAlerts && <AlertCreateForm disabled={busy} onSubmit={(body) => action(() => apiV2.post('/alerts', body), 'Flood alert published.')} />}
      </div>

      <div className="rounded-xl border border-white/[0.07] bg-navy-900/60 p-4">
        <h3 className="text-sm font-semibold text-white">Report a flood incident</h3>
        <p className="mt-1 text-xs text-slate-400">Reporter identity is assigned by Express; citizens cannot set administrative fields.</p>
        {user ? <form onSubmit={submitReport} className="mt-3 grid gap-2 sm:grid-cols-2">
          <Field label="Incident identifier"><Input required minLength={1} maxLength={64} value={report.incidentId} onChange={(e) => setReport({ ...report, incidentId: e.target.value })} /></Field>
          <Field label="Incident type"><Input required maxLength={80} value={report.incidentType} onChange={(e) => setReport({ ...report, incidentType: e.target.value })} /></Field>
          <Field label="Location"><Input required maxLength={240} value={report.location} onChange={(e) => setReport({ ...report, location: e.target.value })} /></Field>
          <Field label="Severity"><Select value={report.severity} onChange={(e) => setReport({ ...report, severity: e.target.value })}>{['MINOR','MODERATE','SEVERE','EXTREME'].map((v) => <option key={v}>{v}</option>)}</Select></Field>
          <Field label="Latitude"><Input required type="number" min={-90} max={90} step="any" value={report.latitude} onChange={(e) => setReport({ ...report, latitude: e.target.value })} /></Field>
          <Field label="Longitude"><Input required type="number" min={-180} max={180} step="any" value={report.longitude} onChange={(e) => setReport({ ...report, longitude: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Details"><Textarea required maxLength={10000} value={report.description} onChange={(e) => setReport({ ...report, description: e.target.value })} /></Field></div>
          <Button type="submit" disabled={busy} className="sm:col-span-2">Submit incident report</Button>
        </form> : <Button className="mt-3" onClick={openLogin}>Sign in to report an incident</Button>}
        {user && <div className="mt-5 border-t border-white/[0.06] pt-4"><h4 className="text-xs font-semibold text-slate-200">Your permitted incident feed</h4>
          {incidents.length ? <ul className="mt-2 space-y-2">{incidents.map((item) => <li key={item._id} className="rounded-lg border border-white/[0.06] p-2.5"><div className="flex justify-between gap-2"><span className="text-xs font-medium text-slate-200">{item.incidentId} · {item.location}</span><span className="text-[10px] text-cyan-300">{item.status}</span></div><p className="mt-1 text-[11px] text-slate-400">{item.description}</p>
            {canManageIncidents && item.status !== 'CLOSED' && <div className="mt-2 flex flex-wrap gap-2">{role !== 'FIELD_RESPONDER' && teams.filter((t) => t.availability === 'AVAILABLE' || t._id === item.assignedTeamId).map((team) => <Button key={team._id} size="sm" variant="secondary" disabled={busy || team._id === item.assignedTeamId} onClick={() => void action(() => apiV2.patch(`/incidents/${item._id}/assign`, { teamId: team._id }), `Assigned ${team.name}.`)}>{team._id === item.assignedTeamId ? `${team.name} assigned` : `Assign ${team.name}`}</Button>)}
              {item.status === 'OPEN' || item.status === 'REPORTED' ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => void action(() => apiV2.patch(`/incidents/${item._id}/status`, { status: 'IN_PROGRESS' }), 'Incident moved to in progress.')}>Start response</Button> : item.status === 'IN_PROGRESS' ? <Button size="sm" variant="ghost" disabled={busy} onClick={() => void action(() => apiV2.patch(`/incidents/${item._id}/status`, { status: 'RESOLVED' }), 'Incident resolved.')}>Resolve</Button> : null}</div>}
          </li>)}</ul> : <p className="mt-2 text-xs text-slate-500">No visible incident reports.</p>}</div>}
      </div>
    </div>

    <div className="rounded-xl border border-white/[0.07] bg-navy-900/60 p-4">
      <div className="flex items-center justify-between gap-3"><div><h3 className="text-sm font-semibold text-white">Response teams</h3><p className="mt-1 text-xs text-slate-400">Public view contains team names, region and availability only.</p></div>{canManageTeams && <TeamCreate disabled={busy} onCreate={(body) => action(() => apiV2.post('/teams', body), 'Response team added.')} />}</div>
      {teams.length ? <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{teams.map((team) => <div key={team._id} className="rounded-lg border border-white/[0.06] p-3"><div className="flex justify-between"><strong className="text-xs text-slate-100">{team.name}</strong><span className="text-[10px] text-cyan-300">{team.availability}</span></div><p className="mt-1 text-[11px] text-slate-400">{team.teamId} · {team.assignedRegion}</p>{canManageTeams && team.availability !== 'BUSY' && <div className="mt-2 flex gap-2">{(['AVAILABLE','OFFLINE'] as const).filter((v) => v !== team.availability).map((v) => <Button key={v} size="sm" variant="ghost" disabled={busy} onClick={() => void action(() => apiV2.patch(`/teams/${team._id}/availability`, { availability: v }), `Team set ${v.toLowerCase()}.`)}>{v}</Button>)}</div>}</div>)}</div> : <p className="mt-3 text-xs text-slate-500">No response teams are registered.</p>}
    </div>

    <div className="rounded-xl border border-white/[0.07] bg-navy-900/60 p-4"><h3 className="text-sm font-semibold text-white">AI safety assistant</h3><p className="mt-1 text-xs text-slate-400">General, advisory-only guidance. It cannot issue an alert or dispatch a team.</p><form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={askGuidance}><Input aria-label="Flood safety question" required minLength={8} maxLength={2000} value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="Ask about flood safety…" /><Button type="submit" disabled={busy || !user}>Get guidance</Button></form>{guidance && <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-black/20 p-3 text-xs leading-relaxed text-slate-300">{guidance}</pre>}</div>
  </section>;
}

function AlertCreateForm({ disabled, onSubmit }: { disabled: boolean; onSubmit: (body: object) => Promise<void> }) {
  const [form, setForm] = useState({ title: '', description: '', severity: 'MODERATE', affectedArea: '', latitude: '', longitude: '' });
  const submit = async (event: FormEvent) => { event.preventDefault(); await onSubmit({ title: form.title, description: form.description, severity: form.severity, affectedArea: form.affectedArea, affectedCoordinates: { latitude: Number(form.latitude), longitude: Number(form.longitude) } }); };
  return <form onSubmit={submit} className="mt-4 space-y-2 border-t border-white/[0.06] pt-3"><h4 className="text-xs font-semibold text-slate-200">Issue an alert</h4><Input required minLength={3} maxLength={180} aria-label="Alert title" placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /><Textarea required aria-label="Alert description" placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /><div className="grid grid-cols-2 gap-2"><Input required aria-label="Affected area" placeholder="Affected area" value={form.affectedArea} onChange={(e) => setForm({ ...form, affectedArea: e.target.value })} /><Select aria-label="Alert severity" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}>{['LOW','MODERATE','HIGH','CRITICAL'].map((v) => <option key={v}>{v}</option>)}</Select></div><div className="grid grid-cols-2 gap-2"><Input required type="number" min={-90} max={90} step="any" aria-label="Affected latitude" placeholder="Latitude" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} /><Input required type="number" min={-180} max={180} step="any" aria-label="Affected longitude" placeholder="Longitude" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} /></div><Button type="submit" size="sm" disabled={disabled}>Publish alert</Button></form>;
}

function TeamCreate({ disabled, onCreate }: { disabled: boolean; onCreate: (body: object) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [teamId, setTeamId] = useState(''); const [name, setName] = useState(''); const [region, setRegion] = useState('');
  const submit = async (event: FormEvent) => { event.preventDefault(); await onCreate({ teamId, name, assignedRegion: region, members: [], availability: 'AVAILABLE' }); setOpen(false); setTeamId(''); setName(''); setRegion(''); };
  if (!open) return <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Add team</Button>;
  return <form onSubmit={(e) => void submit(e)} className="grid gap-2 sm:grid-cols-4"><Input aria-label="Team identifier" required placeholder="Team ID" value={teamId} onChange={(e) => setTeamId(e.target.value)} /><Input aria-label="Team name" required placeholder="Team name" value={name} onChange={(e) => setName(e.target.value)} /><Input aria-label="Team region" required placeholder="Region" value={region} onChange={(e) => setRegion(e.target.value)} /><Button type="submit" size="sm" disabled={disabled}>Create</Button></form>;
}
