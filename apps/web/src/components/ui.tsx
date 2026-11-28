import React from 'react';
import { Icon, type IconName } from './icons';
import { avatarColor, cx, initials } from '@/lib/utils';

export function Button({
  children, variant = 'secondary', size = 'md', icon, className, ...props
}: {
  children?: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'accent';
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
  className?: string;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const variants: Record<string, string> = {
    primary: 'bg-primary-strong text-white hover:bg-primary-strong/90',
    secondary: 'bg-surface text-ink ring-1 ring-line hover:bg-primary-soft hover:text-primary',
    ghost: 'text-muted hover:bg-raised hover:text-ink',
    danger: 'bg-accent-soft text-accent hover:bg-accent-soft/70',
    accent: 'bg-accent-strong text-white hover:bg-accent-deep',
  };
  const sizes: Record<string, string> = {
    sm: 'h-8 px-2.5 text-xs gap-1.5 rounded-lg',
    md: 'h-9 px-3.5 text-sm gap-2 rounded-lg',
    lg: 'h-11 px-5 text-sm gap-2 rounded-lg',
  };
  return (
    <button
      className={cx(
        'inline-flex items-center justify-center font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap',
        variants[variant], sizes[size], className,
      )}
      {...props}
    >
      {icon && <Icon name={icon} size={size === 'sm' ? 14 : 16} />}
      {children}
    </button>
  );
}

export function Badge({
  children, tone = 'neutral', className, icon,
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'primary' | 'accent' | 'warn' | 'danger' | 'info';
  className?: string;
  icon?: IconName;
}) {
  const tones: Record<string, string> = {
    neutral: 'bg-raised text-muted ring-line',
    primary: 'bg-primary-soft text-primary ring-primary/15',
    accent: 'bg-accent-soft text-accent ring-accent/15',
    warn: 'bg-warn/10 text-warn ring-warn/15',
    danger: 'bg-accent-soft text-accent ring-accent/20',
    info: 'bg-primary-soft text-primary ring-primary/15',
  };
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ring-1', tones[tone], className)}>
      {icon && <Icon name={icon} size={11} />}
      {children}
    </span>
  );
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cx('rounded-xl border border-line bg-surface', className)}>{children}</div>;
}

export function Avatar({
  name, size = 36, className, online,
}: {
  name?: string;
  size?: number;
  className?: string;
  online?: boolean;
}) {
  return (
    <span className={cx('relative inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white', avatarColor(name ?? '?'), className)} style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {initials(name)}
      {online !== undefined && (
        <span className={cx('absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-surface', online ? 'bg-primary' : 'bg-muted')} />
      )}
    </span>
  );
}

export function Toggle({
  checked, onChange, label, disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx('relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50', checked ? 'bg-primary-strong' : 'bg-raised ring-1 ring-line')}
    >
      <span className={cx('absolute top-0.5 h-5 w-5 rounded-full bg-surface ring-1 ring-line transition-all', checked ? 'left-[22px]' : 'left-0.5')} />
    </button>
  );
}

export function Field({
  label, hint, children, className,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1.5 block text-xs font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] leading-relaxed text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass =
  'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none transition-colors placeholder:text-muted/70 focus:border-primary focus:ring-1 focus:ring-primary/15';

export function SectionTitle({
  title, subtitle, action, icon,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  icon?: IconName;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="flex items-center gap-2">
          {icon && <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-soft text-primary"><Icon name={icon} size={17} /></span>}
          <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">{title}</h1>
        </div>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({
  icon = 'inbox', title, description, action,
}: {
  icon?: IconName;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-primary-soft text-primary"><Icon name={icon} size={22} /></span>
      <h3 className="text-sm font-bold text-ink">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Modal({
  open, onClose, title, children, width = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  width?: string;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button aria-label="Cerrar" className="absolute inset-0 bg-ink/30" onClick={onClose} />
      <div className={cx('relative w-full rounded-xl border border-line bg-surface p-5 shadow-pop animate-fade-up', width)}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-bold text-ink">{title}</h2>
          <button onClick={onClose} aria-label="Cerrar" className="rounded-lg p-1.5 text-muted hover:bg-raised hover:text-ink"><Icon name="close" size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ProgressBar({ value, tone = 'primary' }: { value: number; tone?: 'primary' | 'accent' | 'warn' }) {
  const tones = { primary: 'bg-primary-strong', accent: 'bg-accent-strong', warn: 'bg-warn' };
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-raised">
      <div className={cx('h-full rounded-full transition-all', tones[tone])} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}
