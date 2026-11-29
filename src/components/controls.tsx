import { useId, type ReactNode } from 'react';

interface SegProps<T extends string> {
  label: string;
  value: T | null;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
  small?: boolean;
}

/** A row of toggle buttons where one is pressed. */
export function Seg<T extends string>({ label, value, options, onChange, small }: SegProps<T>) {
  return (
    <div className={small ? 'seg sm' : 'seg'} role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

interface StepperProps {
  value: number;
  min: number;
  max?: number;
  label: string;
  lessLabel: string;
  moreLabel: string;
  onChange: (value: number) => void;
  small?: boolean;
}

/** Number field with − and + buttons. */
export function Stepper({ value, min, max = Number.MAX_SAFE_INTEGER, label, lessLabel, moreLabel, onChange, small }: StepperProps) {
  const id = useId();
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <span className={small ? 'step sm' : 'step'}>
      <button type="button" aria-label={lessLabel} disabled={value <= min} onClick={() => onChange(clamp(value - 1))}>
        −
      </button>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        aria-label={label}
        min={min}
        max={max === Number.MAX_SAFE_INTEGER ? undefined : max}
        value={value}
        onChange={(e) => {
          const n = Number.parseInt(e.target.value, 10);
          if (!Number.isNaN(n)) onChange(clamp(n));
        }}
      />
      <button type="button" aria-label={moreLabel} disabled={value >= max} onClick={() => onChange(clamp(value + 1))}>
        +
      </button>
    </span>
  );
}

export function Check({ checked, label, onChange }: { checked: boolean; label: string; onChange: (checked: boolean) => void }) {
  return (
    <label className="ick" title={label}>
      <input type="checkbox" checked={checked} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden="true" />
    </label>
  );
}

export function Toggle({ checked, label, onChange }: { checked: boolean; label: string; onChange: (checked: boolean) => void }) {
  return (
    <label className="tgl">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

export function KeyIcon() {
  return (
    <svg className="i" viewBox="-12 -12 24 24" aria-hidden="true">
      <circle cx="-4.5" r="5.5" fill="currentColor" />
      <circle cx="-4.5" r="2" fill="var(--panel)" />
      <path d="M0-2H10V2H7.5V5H5V2H0Z" fill="currentColor" />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg className="i" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 8.5L6.5 12L13 4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CrossIcon() {
  return (
    <svg className="i" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 4L12 12M12 4L4 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function LockIcon() {
  return (
    <svg className="i" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="3" y="7" width="10" height="7.5" rx="1.5" fill="currentColor" />
      <path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

/** An arrow out of a box: the link opens another site in a new tab. */
export function ExternalIcon() {
  return (
    <svg className="i" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M9 3H13V7M13 3L7.5 8.5M11.5 10V13H3V4.5H6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
