import React from 'react';
import { Check, Minus } from 'lucide-react';
import { percentColor } from '../../utils/schedule';

/** Единый вид полей ввода */
export const inputClass =
  'w-full min-h-11 px-3.5 py-2 rounded-xl bg-subtle border border-line text-[15px] text-fg placeholder:text-faint outline-none focus:border-accent transition-colors';

export const Field: React.FC<{ label: string; hint?: string; error?: string; children: React.ReactNode; className?: string }> = ({
  label, hint, error, children, className = '',
}) => (
  <label className={`block ${className}`}>
    <span className="block text-sm text-muted mb-1.5">{label}</span>
    {children}
    {error ? <span role="alert" className="block text-sm text-danger-text mt-1.5">{error}</span>
      : hint ? <span className="block text-sm text-faint mt-1.5">{hint}</span> : null}
  </label>
);

/** Переключатель «вкл / выкл» */
export const Switch: React.FC<{ label: React.ReactNode; hint?: string; checked: boolean; onChange: (on: boolean) => void }> = ({
  label, hint, checked, onChange,
}) => (
  <label className="flex items-center gap-4 min-h-11 cursor-pointer">
    <span className="flex-1">
      <span className="block text-[15px]">{label}</span>
      {hint && <span className="block text-sm text-muted">{hint}</span>}
    </span>
    <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
    <span
      aria-hidden
      className={`relative shrink-0 w-11 h-6.5 rounded-full transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent ${
        checked ? 'bg-accent' : 'bg-line-strong'
      }`}
    >
      <span
        className={`absolute top-0.75 left-0.75 w-5 h-5 rounded-full transition-transform ${
          checked ? 'translate-x-4.5 bg-on-accent' : 'bg-fg'
        }`}
      />
    </span>
  </label>
);

type CheckState = boolean | 'mixed';

/** Галочка с областью нажатия 40×40: квадратная для шагов, круглая для дел */
export const CheckButton: React.FC<{
  checked: CheckState;
  label: string;
  onClick: () => void;
  round?: boolean;
  disabled?: boolean;
}> = ({ checked, label, onClick, round, disabled }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={onClick}
    className="group/check shrink-0 w-10 h-10 inline-flex items-center justify-center rounded-full disabled:opacity-35 disabled:cursor-not-allowed"
  >
    <span
      className={`flex items-center justify-center border-2 transition-colors ${round ? 'w-6.5 h-6.5 rounded-full' : 'w-5.5 h-5.5 rounded-md'} ${
        checked === true
          ? 'bg-done border-done text-white'
          : checked === 'mixed'
            ? 'border-done text-done'
            : 'border-faint group-hover/check:border-fg'
      }`}
    >
      {checked === true && <Check className="w-3.5 h-3.5" strokeWidth={3.5} />}
      {checked === 'mixed' && <Minus className="w-3.5 h-3.5" strokeWidth={3.5} />}
    </span>
  </button>
);

export const ProgressBar: React.FC<{ percent: number; label: string; className?: string }> = ({ percent, label, className = 'h-1.5' }) => (
  <div
    role="progressbar"
    aria-label={label}
    aria-valuenow={percent}
    aria-valuemin={0}
    aria-valuemax={100}
    className={`w-full rounded-full bg-track overflow-hidden ${className}`}
  >
    <div
      className="h-full rounded-full transition-[width,background-color] duration-500"
      style={{ width: `${percent}%`, background: percentColor(percent) }}
    />
  </div>
);

export const EmptyState: React.FC<{ title: string; text?: string; children?: React.ReactNode }> = ({ title, text, children }) => (
  <div className="card rounded-3xl px-6 py-12 text-center">
    <p className="text-base font-medium">{title}</p>
    {text && <p className="text-sm text-muted mt-1.5 max-w-sm mx-auto">{text}</p>}
    {children && <div className="flex flex-wrap justify-center gap-2 mt-5">{children}</div>}
  </div>
);
