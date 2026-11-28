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
