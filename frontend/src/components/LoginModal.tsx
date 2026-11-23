import { useState, type FormEvent } from 'react';
import { KeyRound, LockKeyhole, ShieldCheck, UserRound, Waves } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Alert, Button, Field, Input, Modal } from '@/components/ui';
import { ApiError } from '@/services/api';

const demoAccounts = [
  { role: 'Administrator', username: 'admin', password: 'Admin@123' },
  { role: 'Responder', username: 'responder', password: 'Responder@123' },
  { role: 'Viewer', username: 'viewer', password: 'Viewer@123' },
];

export function LoginModal() {
  const { loginOpen, closeLogin, login } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(username.trim(), password);
      setUsername('');
      setPassword('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={loginOpen}
      onClose={closeLogin}
      title="Operator authentication"
      subtitle="JWT-protected management actions. Public dashboards remain readable without an account."
      size="sm"
    >
      <div className="mb-5 flex items-center gap-3 rounded-lg border border-cyan-500/15 bg-cyan-500/[0.05] px-3 py-3">
        <div className="rounded-lg border border-cyan-500/25 bg-cyan-500/10 p-2 text-cyan-300">
          <ShieldCheck size={18} />
        </div>
        <p className="text-[11px] leading-relaxed text-slate-400">
          Credentials are demo-only. Passwords are stored as bcrypt hashes and API writes require a valid JWT.
        </p>
      </div>

      <form onSubmit={submit} className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Username" required>
          <div className="relative">
            <UserRound size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <Input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="admin"
              autoComplete="username"
              className="pl-9"
              required
            />
          </div>
        </Field>
        <Field label="Password" required>
          <div className="relative">
            <LockKeyhole size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <Input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              className="pl-9"
              required
            />
          </div>
        </Field>
        <Button type="submit" className="w-full" size="lg" loading={loading} icon={KeyRound}>
          Authenticate operator
        </Button>
      </form>

      <div className="mt-5 border-t border-white/[0.06] pt-4">
        <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Demo accounts</p>
        <div className="grid gap-1.5">
          {demoAccounts.map((account) => (
            <button
              key={account.username}
              type="button"
              onClick={() => {
                setUsername(account.username);
                setPassword(account.password);
                setError('');
              }}
              className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-navy-900/60 px-3 py-2 text-left transition hover:border-cyan-500/25 hover:bg-cyan-500/[0.04]"
            >
              <span className="flex items-center gap-2 text-xs text-slate-300">
                <Waves size={13} className="text-cyan-500" />
                {account.role}
              </span>
              <span className="font-mono text-[10px] text-slate-500">
                {account.username} / {account.password}
              </span>
            </button>
          ))}
        </div>
      </div>
    </Modal>
  );
}
