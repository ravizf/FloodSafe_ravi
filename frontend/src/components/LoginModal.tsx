import { useState, type FormEvent } from 'react';
import { KeyRound, LockKeyhole, ShieldCheck, UserRound } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Alert, Button, Field, Input, Modal } from '@/components/ui';
import { ApiError } from '@/services/api';

export function LoginModal() {
  const { loginOpen, closeLogin, login, register } = useAuth();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (creatingAccount) await register(name.trim(), email.trim(), password);
      else await login(email.trim(), password);
      setEmail('');
      setName('');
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
      title={creatingAccount ? 'Create citizen account' : 'FloodSafe sign-in'}
      subtitle="Express verifies your account and issues a short-lived access session."
      size="sm"
    >
      <div className="mb-5 flex items-center gap-3 rounded-lg border border-cyan-500/15 bg-cyan-500/[0.05] px-3 py-3">
        <div className="rounded-lg border border-cyan-500/25 bg-cyan-500/10 p-2 text-cyan-300">
          <ShieldCheck size={18} />
        </div>
        <p className="text-[11px] leading-relaxed text-slate-400">
          Sign in with your FloodSafe account. Access is verified by the server and operational actions are permission checked.
        </p>
      </div>

      <form onSubmit={submit} className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {creatingAccount && <Field label="Full name" required>
          <div className="relative">
            <UserRound size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Your name" autoComplete="name" className="pl-9" minLength={2} maxLength={100} required />
          </div>
        </Field>}
        <Field label="Email" required>
          <div className="relative">
            <UserRound size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <Input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.org"
              autoComplete="email"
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
              minLength={creatingAccount ? 12 : undefined}
              maxLength={72}
              required
            />
          </div>
        </Field>
        <Button type="submit" className="w-full" size="lg" loading={loading} icon={KeyRound}>
          {creatingAccount ? 'Create account' : 'Sign in'}
        </Button>
      </form>

      <div className="mt-5 border-t border-white/[0.06] pt-4 text-center">
        <button type="button" onClick={() => { setCreatingAccount((value) => !value); setError(''); }} className="text-xs text-cyan-300 hover:text-cyan-200">
          {creatingAccount ? 'Already have an account? Sign in' : 'New citizen? Create an account'}
        </button>
      </div>
    </Modal>
  );
}
