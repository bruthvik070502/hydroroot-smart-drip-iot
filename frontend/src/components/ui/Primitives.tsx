import React from 'react';
import { Loader2 } from 'lucide-react';
import type { ZoneFsmState } from '../../types';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost' | 'cream';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  leftIcon,
  rightIcon,
  className = '',
  disabled,
  children,
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2593F] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF7F2] active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100';

  const variants = {
    primary:
      'bg-[#C2593F] text-[#FFFDFA] hover:bg-[#A84730] shadow-sm shadow-[#C2593F]/25 hover:shadow-md hover:shadow-[#C2593F]/30',
    secondary:
      'bg-[#F9EAE5] text-[#1F1916] hover:bg-[#F2D0C5] border border-[#E7C0B3]',
    outline:
      'bg-[#FFFDFA] text-[#1F1916] border border-[#DED2C3] hover:bg-[#F3ECE2] hover:border-[#C2593F]/50 shadow-sm',
    cream:
      'bg-[#FAF7F2] text-[#1F1916] border border-[#E6DCD0] hover:bg-white shadow-sm',
    danger: 'bg-rose-700 text-white hover:bg-rose-800 shadow-sm',
    ghost: 'bg-transparent text-[#5C524B] hover:bg-[#EFE6DA] hover:text-[#1F1916]',
  };

  const sizes = {
    sm: 'text-xs px-3 py-2 min-h-[36px]',
    md: 'text-sm px-4 py-2.5 min-h-[42px]',
    lg: 'text-base px-5 py-3 min-h-[48px]',
  };

  return (
    <button
      disabled={disabled || loading}
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : leftIcon}
      {children}
      {!loading && rightIcon}
    </button>
  );
}

export function Card({
  children,
  className = '',
  hover = false,
}: {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
}) {
  return (
    <div
      className={`rounded-2xl border border-[#E6DCD0] bg-[#FFFDFA]/90 backdrop-blur-md shadow-[0_6px_28px_rgba(31,25,22,0.05)] ${
        hover
          ? 'transition-all duration-200 hover:-translate-y-1 hover:border-[#C2593F]/45 hover:shadow-[0_14px_34px_rgba(194,89,63,0.10)]'
          : ''
      } ${className}`}
    >
      {children}
    </div>
  );
}

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
}

export function Input({ label, error, helperText, className = '', id, ...props }: InputProps) {
  const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-sm font-medium text-[#3C332D]">
          {label} {props.required && <span className="text-[#C2593F]">*</span>}
        </label>
      )}
      <input
        id={inputId}
        className={`w-full rounded-xl border bg-[#FFFDFA] px-3.5 py-2.5 text-sm text-[#1F1916] placeholder:text-[#9A8E84] transition-colors focus:outline-none focus:ring-2 ${
          error
            ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
            : 'border-[#DDD1C2] focus:border-[#C2593F] focus:ring-[#C2593F]/20'
        } disabled:bg-[#F3ECE2] disabled:text-[#8C8076] ${className}`}
        {...props}
      />
      {error && <p className="text-xs font-medium text-rose-700">{error}</p>}
      {!error && helperText && <p className="text-xs text-[#6E635B]">{helperText}</p>}
    </div>
  );
}

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
}

export function Select({ label, error, className = '', id, children, ...props }: SelectProps) {
  const selectId = id || (label ? label.toLowerCase().replace(/\s+/g, '-') : undefined);
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={selectId} className="block text-sm font-medium text-[#3C332D]">
          {label}
        </label>
      )}
      <select
        id={selectId}
        className={`w-full rounded-xl border border-[#DDD1C2] bg-[#FFFDFA] px-3.5 py-2.5 text-sm text-[#1F1916] focus:border-[#C2593F] focus:outline-none focus:ring-2 focus:ring-[#C2593F]/20 disabled:bg-[#F3ECE2] ${className}`}
        {...props}
      >
        {children}
      </select>
      {error && <p className="text-xs font-medium text-rose-700">{error}</p>}
    </div>
  );
}

export function StateBadge({ state, moisture, min }: { state: ZoneFsmState; moisture?: number; min?: number }) {
  const isDryIdle = state === 'IDLE' && moisture !== undefined && min !== undefined && moisture < min;
  const styles: Record<string, string> = {
    IDLE: isDryIdle
      ? 'bg-amber-100 text-amber-900 border-amber-300'
      : 'bg-[#F3ECE2] text-[#3C332D] border-[#DDD1C2]',
    WATERING: 'bg-[#F9EAE5] text-[#8F3A26] border-[#E7C0B3]',
    COOLDOWN: 'bg-stone-100 text-stone-700 border-stone-300',
    MANUAL: 'bg-[#EFE6DA] text-[#5C2519] border-[#D8C5B0]',
    FAULT_LOCKED: 'bg-rose-100 text-rose-900 border-rose-300',
  };
  const label = isDryIdle ? 'NEEDS WATER' : state === 'IDLE' ? 'OPTIMAL' : state.replace('_', ' ');

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${styles[state] || styles.IDLE}`}>
      {state === 'WATERING' && <span className="h-1.5 w-1.5 rounded-full bg-[#C2593F] animate-ping" />}
      {label}
    </span>
  );
}

export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-2xl bg-[#EBE1D4] ${className}`} />;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D7C9B8] bg-[#FFFDFA]/90 backdrop-blur-md p-10 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F9EAE5] text-[#C2593F] border border-[#F2D0C5]">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-[#1F1916]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[#5C524B]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
