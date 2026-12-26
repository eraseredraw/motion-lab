import React from 'react';

export interface SliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  digits?: number;
  hint?: string;
  onChange: (value: number) => void;
}

export function Slider({ label, value, min, max, step = 0.01, unit = '', digits = 2, hint, onChange }: SliderProps) {
  const display = Number.isFinite(value) ? value.toFixed(digits) : '0';
  return (
    <label className="ctrl-slider">
      <div className="ctrl-row">
        <span className="ctrl-label">{label}</span>
        <span className="ctrl-value">{display}{unit}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value))}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      {hint && <span className="ctrl-hint">{hint}</span>}
    </label>
  );
}

export interface ToggleProps {
  label: string;
  checked: boolean;
  hint?: string;
  onChange: (checked: boolean) => void;
}

export function Toggle({ label, checked, hint, onChange }: ToggleProps) {
  return (
    <label className="ctrl-toggle">
      <div>
        <div className="ctrl-label">{label}</div>
        {hint && <div className="ctrl-hint">{hint}</div>}
      </div>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch" aria-hidden="true" />
    </label>
  );
}

export interface SegmentedProps<T extends string> {
  label?: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}

export function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  return (
    <div className="ctrl-segmented-wrap">
      {label && <div className="ctrl-label">{label}</div>}
      <div className="segmented" role="group">
        {options.map((opt) => (
          <button
            key={opt.value}
            type="button"
            className={opt.value === value ? 'seg active' : 'seg'}
            onClick={() => onChange(opt.value)}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export interface SectionProps {
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  badge?: string;
  children: React.ReactNode;
}

export function Section({ title, subtitle, defaultOpen = true, badge, children }: SectionProps) {
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <section className={`panel ${open ? 'open' : ''}`}>
      <button type="button" className="panel-head" onClick={() => setOpen((v) => !v)}>
        <div className="panel-title-wrap">
          <span className="panel-title">{title}</span>
          {subtitle && <span className="panel-subtitle">{subtitle}</span>}
        </div>
        <div className="panel-right">
          {badge && <span className="badge">{badge}</span>}
          <span className="chevron">{open ? '▾' : '▸'}</span>
        </div>
      </button>
      {open && <div className="panel-body">{children}</div>}
    </section>
  );
}

export function Button({
  children, onClick, variant = 'ghost', disabled, title,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'danger' | 'accent';
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button type="button" className={`btn btn-${variant}`} onClick={onClick} disabled={disabled} title={title}>
      {children}
    </button>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  );
}
