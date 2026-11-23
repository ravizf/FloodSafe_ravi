import {
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Info,
  Loader2,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { cn } from '@/utils/cn';
import { riskColor, riskBg, statusStyle } from '@/utils/format';
import type { RiskLevel } from '@/types';

/* ------------------------------------------------------------------ Button */
type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: LucideIcon;
}

const buttonVariants: Record<ButtonVariant, string> = {
  primary:
    'bg-cyan-500 text-navy-950 font-semibold hover:bg-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.18)] disabled:bg-cyan-500/40',
  secondary: 'bg-navy-700 text-slate-100 hover:bg-navy-600 border border-white/10',
  outline: 'border border-cyan-500/35 text-cyan-300 hover:bg-cyan-500/10',
  ghost: 'text-slate-300 hover:bg-white/5 hover:text-white',
  danger: 'bg-red-500/15 text-red-300 border border-red-500/30 hover:bg-red-500/25',
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-10 px-4 text-sm gap-2',
  lg: 'h-11 px-5 text-sm gap-2',
};

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon: Icon,
  className,
  children,
  disabled,
  ...props
}: ButtonProps) {
  return (
    <button
      className={cn(
        'inline-flex items-center justify-center rounded-lg transition-all duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/60 disabled:cursor-not-allowed disabled:opacity-60',
        buttonVariants[variant],
        buttonSizes[size],
        className,
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? <Loader2 size={15} className="animate-spin" /> : Icon ? <Icon size={15} /> : null}
      {children}
    </button>
  );
}

/* -------------------------------------------------------------------- Card */
interface PanelProps {
  children: ReactNode;
  className?: string;
  title?: string;
  subtitle?: string;
  action?: ReactNode;
  accent?: string;
  noPadding?: boolean;
}

export function Panel({ children, className, title, subtitle, action, accent, noPadding }: PanelProps) {
  return (
    <section
      className={cn(
        'relative overflow-hidden rounded-xl border border-white/[0.07] bg-navy-850/70 shadow-panel backdrop-blur-sm',
        className,
      )}
    >
      {accent && <div className="absolute inset-x-0 top-0 h-px" style={{ background: accent }} />}
      {(title || action) && (
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.06] px-5 py-4">
          <div>
            {title && <h2 className="text-sm font-semibold tracking-wide text-white">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-slate-400">{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      <div className={noPadding ? '' : 'p-5'}>{children}</div>
    </section>
  );
}

/* ------------------------------------------------------------------- Badge */
export function Badge({
  children,
  tone,
  className,
  dot = false,
}: {
  children: ReactNode;
  tone?: string;
  className?: string;
  dot?: boolean;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ring-1 ring-inset',
        tone ? statusStyle[tone] ?? 'bg-slate-500/10 text-slate-300 ring-slate-500/30' : 'bg-white/5 text-slate-300 ring-white/10',
        className,
      )}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}

export function RiskBadge({ level, className }: { level: RiskLevel; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ring-1 ring-inset',
        riskBg[level],
        className,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: riskColor[level] }} />
      {level}
    </span>
  );
}

/* ------------------------------------------------------------------- Modal */
interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const modalSizes = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', xl: 'max-w-6xl' };

export function Modal({ open, onClose, title, subtitle, children, footer, size = 'md' }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handler);
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => dialogRef.current?.focus(), 20);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handler);
      document.body.style.overflow = '';
      previouslyFocused?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[1000] flex items-start justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm sm:items-center">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn(
          'my-4 w-full animate-fade-up rounded-2xl border border-white/10 bg-navy-850 shadow-2xl outline-none',
          modalSizes[size],
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-white/10 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-white">{title}</h2>
            {subtitle && <p className="mt-1 max-w-2xl text-xs leading-relaxed text-slate-400">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-white"
          >
            <X size={18} />
          </button>
        </div>
        <div className="max-h-[70vh] overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- Forms */
export function Field({
  label,
  children,
  hint,
  error,
  className,
  required,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  error?: string;
  className?: string;
  required?: boolean;
}) {
  return (
    <label className={cn('block', className)}>
      <span className="mb-1.5 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        {label}
        {required && <span className="text-red-400">*</span>}
      </span>
      {children}
      {hint && !error && <span className="mt-1 block text-[10px] leading-relaxed text-slate-500">{hint}</span>}
      {error && <span className="mt-1 block text-[10px] text-red-400">{error}</span>}
    </label>
  );
}

const inputStyles =
  'w-full rounded-lg border border-white/10 bg-navy-900/80 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 transition focus:border-cyan-500/50 focus:outline-none focus:ring-1 focus:ring-cyan-500/25 disabled:opacity-50';

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(inputStyles, className)} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(inputStyles, 'cursor-pointer', className)} {...props}>
      {children}
    </select>
  );
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(inputStyles, 'min-h-24 resize-y', className)} {...props} />;
}

/* ------------------------------------------------------------ States/blocks */
export function Alert({
  children,
  tone = 'info',
  className,
  onClose,
}: {
  children: ReactNode;
  tone?: 'info' | 'success' | 'error' | 'warning';
  className?: string;
  onClose?: () => void;
}) {
  const styles = {
    info: 'border-cyan-500/25 bg-cyan-500/[0.07] text-cyan-200',
    success: 'border-green-500/25 bg-green-500/[0.07] text-green-300',
    error: 'border-red-500/25 bg-red-500/[0.07] text-red-300',
    warning: 'border-orange-500/25 bg-orange-500/[0.07] text-orange-300',
  }[tone];
  const Icon = tone === 'error' ? AlertTriangle : tone === 'success' ? CheckCircle2 : tone === 'warning' ? ShieldAlert : Info;
  return (
    <div className={cn('flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-xs leading-relaxed', styles, className)} role={tone === 'error' || tone === 'warning' ? 'alert' : 'status'}>
      <Icon size={15} className="mt-0.5 shrink-0" />
      <div className="flex-1">{children}</div>
      {onClose && (
        <button type="button" onClick={onClose} className="opacity-60 hover:opacity-100" aria-label="Dismiss">
          <X size={13} />
        </button>
      )}
    </div>
  );
}

export function LoadingPanel({ label = 'Loading telemetry', className }: { label?: string; className?: string }) {
  return (
    <div className={cn('flex min-h-48 flex-col items-center justify-center gap-3 text-slate-400', className)}>
      <div className="relative h-10 w-10">
        <div className="absolute inset-0 rounded-full border border-cyan-500/20" />
        <div className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-cyan-400" />
      </div>
      <span className="text-[11px] uppercase tracking-[0.2em]">{label}</span>
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
  className,
}: {
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div className={cn('flex min-h-48 flex-col items-center justify-center gap-3 px-6 text-center', className)}>
      <div className="rounded-full border border-red-500/25 bg-red-500/10 p-3 text-red-400">
        <AlertTriangle size={22} />
      </div>
      <div>
        <p className="text-sm font-medium text-slate-200">Data link unavailable</p>
        <p className="mt-1 max-w-md text-xs text-slate-400">{message}</p>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" icon={RefreshCw} onClick={onRetry}>
          Retry connection
        </Button>
      )}
    </div>
  );
}

export function EmptyState({ title, detail, icon: Icon = Info }: { title: string; detail?: string; icon?: LucideIcon }) {
  return (
    <div className="flex min-h-36 flex-col items-center justify-center gap-2 px-6 text-center">
      <Icon size={22} className="text-slate-600" />
      <p className="text-sm font-medium text-slate-300">{title}</p>
      {detail && <p className="max-w-sm text-xs text-slate-500">{detail}</p>}
    </div>
  );
}

/* ---------------------------------------------------------------- Stat card */
export function StatCard({
  label,
  value,
  unit,
  icon: Icon,
  tone = 'cyan',
  detail,
  trend,
}: {
  label: string;
  value: string | number;
  unit?: string;
  icon: LucideIcon;
  tone?: 'cyan' | 'blue' | 'red' | 'orange' | 'green' | 'violet';
  detail?: string;
  trend?: ReactNode;
}) {
  const tones = {
    cyan: { text: 'text-cyan-400', bg: 'bg-cyan-500/10', border: 'border-cyan-500/15', strip: 'bg-cyan-400' },
    blue: { text: 'text-blue-400', bg: 'bg-blue-500/10', border: 'border-blue-500/15', strip: 'bg-blue-400' },
    red: { text: 'text-red-400', bg: 'bg-red-500/10', border: 'border-red-500/15', strip: 'bg-red-400' },
    orange: { text: 'text-orange-400', bg: 'bg-orange-500/10', border: 'border-orange-500/15', strip: 'bg-orange-400' },
    green: { text: 'text-green-400', bg: 'bg-green-500/10', border: 'border-green-500/15', strip: 'bg-green-400' },
    violet: { text: 'text-violet-400', bg: 'bg-violet-500/10', border: 'border-violet-500/15', strip: 'bg-violet-400' },
  }[tone];
  return (
    <div className="group relative overflow-hidden rounded-xl border border-white/[0.07] bg-navy-850/75 p-4 shadow-panel transition-colors hover:border-white/[0.12]">
      <div className={cn('absolute left-0 top-0 h-full w-0.5', tones.strip)} />
      <div className="flex items-start justify-between gap-3">
        <span className="text-[10px] font-semibold uppercase tracking-[0.13em] text-slate-400">{label}</span>
        <span className={cn('rounded-lg border p-1.5', tones.bg, tones.border, tones.text)}>
          <Icon size={14} />
        </span>
      </div>
      <div className="mt-3 flex items-end gap-1.5">
        <span className="font-mono text-2xl font-semibold tracking-tight text-white">{value}</span>
        {unit && <span className="mb-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-500">{unit}</span>}
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span className="truncate text-[10px] text-slate-500">{detail}</span>
        {trend}
      </div>
    </div>
  );
}

/* --------------------------------------------------------------- Page header */
export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col justify-between gap-4 border-b border-white/[0.06] pb-5 sm:flex-row sm:items-end">
      <div>
        <div className="mb-1 flex items-center gap-2">
          <span className="h-1 w-6 rounded-full bg-cyan-400" />
          <span className="text-[10px] font-semibold uppercase tracking-[0.25em] text-cyan-400">{eyebrow}</span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-[28px]">{title}</h1>
        <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-slate-400">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* --------------------------------------------------------------------- Tabs */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  className,
}: {
  tabs: { id: T; label: string; count?: number }[];
  value: T;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div className={cn('flex gap-1 overflow-x-auto rounded-lg border border-white/[0.07] bg-navy-900/60 p-1', className)} role="tablist">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={value === tab.id}
          onClick={() => onChange(tab.id)}
          className={cn(
            'flex shrink-0 items-center gap-2 rounded-md px-3 py-1.5 text-xs font-medium transition',
            value === tab.id
              ? 'bg-cyan-500/15 text-cyan-300 shadow-[inset_0_0_0_1px_rgba(34,211,238,0.2)]'
              : 'text-slate-400 hover:bg-white/5 hover:text-slate-200',
          )}
        >
          {tab.label}
          {tab.count !== undefined && (
            <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[9px] text-slate-400">{tab.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/* -------------------------------------------------------------------- Gauge */
export function RiskGauge({ score, category, size = 220 }: { score: number; category: RiskLevel; size?: number }) {
  const radius = 80;
  const circumference = Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, score));
  const dash = (clamped / 100) * circumference;
  const color = riskColor[category];

  return (
    <div className="relative mx-auto" style={{ width: size, height: size * 0.62 }} role="img" aria-label={`Risk score ${score} out of 100, ${category}`}>
      <svg viewBox="0 0 200 112" className="h-full w-full">
        <defs>
          <linearGradient id="gaugeTrack" x1="0" x2="1">
            <stop offset="0%" stopColor="#12263f" />
            <stop offset="100%" stopColor="#0a1628" />
          </linearGradient>
          <filter id="gaugeGlow">
            <feGaussianBlur stdDeviation="2.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          stroke="url(#gaugeTrack)"
          strokeWidth="14"
          strokeLinecap="round"
        />
        <path
          d="M 20 100 A 80 80 0 0 1 180 100"
          fill="none"
          stroke={color}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference}`}
          filter="url(#gaugeGlow)"
          className="transition-all duration-700 ease-out"
        />
        {[0, 25, 50, 75, 100].map((tick) => {
          const angle = Math.PI - (tick / 100) * Math.PI;
          const x1 = 100 + Math.cos(angle) * 64;
          const y1 = 100 - Math.sin(angle) * 64;
          const x2 = 100 + Math.cos(angle) * 59;
          const y2 = 100 - Math.sin(angle) * 59;
          return <line key={tick} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#334155" strokeWidth="1" />;
        })}
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center">
        <div className="font-mono text-4xl font-semibold tracking-tight text-white">{clamped.toFixed(1)}</div>
        <div className="mt-0.5 text-[10px] font-bold uppercase tracking-[0.25em]" style={{ color }}>
          {category} RISK
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------- Section title */
export function SectionTitle({ icon: Icon, title, hint }: { icon: LucideIcon; title: string; hint?: string }) {
  return (
    <div className="flex items-center gap-2">
      <Icon size={14} className="text-cyan-400" />
      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">{title}</h3>
      {hint && <span className="text-[10px] text-slate-500">{hint}</span>}
    </div>
  );
}

export function DataRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-white/[0.05] py-2 text-xs last:border-0">
      <span className="text-slate-500">{label}</span>
      <span className="text-right font-medium text-slate-200">{value}</span>
    </div>
  );
}

export function LinkButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-400 transition hover:text-cyan-300"
    >
      {children}
      <ChevronRight size={12} />
    </button>
  );
}
