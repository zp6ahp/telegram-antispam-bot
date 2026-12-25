'use client';

import type { ChangeEvent, ReactNode, Ref } from 'react';
import { useI18n } from './i18n/I18nProvider';

export interface CardProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function Card({ title, subtitle, children, actions, className = '' }: CardProps) {
  const hasHead = Boolean(title || actions);
  return (
    <section className={`card ${className}`}>
      {hasHead && (
        <div className="card-head">
          <div className="card-head-text">
            {title && <h2 className="card-title">{title}</h2>}
            {subtitle && <p className="card-sub">{subtitle}</p>}
          </div>
          {actions && <div className="card-actions">{actions}</div>}
        </div>
      )}
      <div className="card-body">{children}</div>
    </section>
  );
}

export interface ToggleProps {
  label: ReactNode;
  hint?: ReactNode;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}

export function Toggle({ label, hint, checked, onChange, disabled = false }: ToggleProps) {
  return (
    <label className={`toggle ${disabled ? 'is-disabled' : ''}`}>
      <span className="toggle-text">
        <span className="toggle-label">{label}</span>
        {hint && <span className="toggle-hint">{hint}</span>}
      </span>
      <input
        type="checkbox"
        checked={Boolean(checked)}
        onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.checked)}
        disabled={disabled}
      />
      <span className="switch" aria-hidden="true" />
    </label>
  );
}

export interface FieldProps {
  label?: ReactNode;
  hint?: ReactNode;
  children?: ReactNode;
}

export function Field({ label, hint, children }: FieldProps) {
  return (
    <div className="field">
      {label && <div className="field-label">{label}</div>}
      {children}
      {hint && <div className="field-hint">{hint}</div>}
    </div>
  );
}

export interface TextInputProps {
  value?: string | number | null;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  mono?: boolean;
}

export function TextInput({ value, onChange, placeholder, type = 'text', mono = false }: TextInputProps) {
  return (
    <input
      className={`input ${mono ? 'mono' : ''}`}
      type={type}
      value={value ?? ''}
      placeholder={placeholder}
      onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
      autoComplete="off"
      spellCheck={false}
    />
  );
}

export interface NumberInputProps {
  value?: string | number | null;
  onChange: (value: number | string) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: ReactNode;
}

export function NumberInput({ value, onChange, min, max, step = 1, suffix }: NumberInputProps) {
  return (
    <div className="num-wrap">
      <input
        className="input num"
        type="number"
        inputMode="numeric"
        value={value ?? ''}
        min={min}
        max={max}
        step={step}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const v = e.target.value;
          onChange(v === '' ? '' : Number(v));
        }}
      />
      {suffix && <span className="num-suffix">{suffix}</span>}
    </div>
  );
}

export interface TextAreaProps {
  value?: string | number | null;
  onChange: (value: string) => void;
  rows?: number;
  placeholder?: string;
  mono?: boolean;
  textareaRef?: Ref<HTMLTextAreaElement> | null;
  onSelect?: () => void;
  onKeyUp?: () => void;
  onClick?: () => void;
}

export function TextArea({
  value,
  onChange,
  rows = 5,
  placeholder,
  mono = false,
  textareaRef = null,
  ...rest
}: TextAreaProps) {
  return (
    <textarea
      ref={textareaRef}
      className={`input textarea ${mono ? 'mono' : ''}`}
      rows={rows}
      value={value ?? ''}
      placeholder={placeholder}
      onChange={(e: ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value)}
      spellCheck={false}
      {...rest}
    />
  );
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps {
  value?: string | number | null;
  onChange: (value: string) => void;
  options: SelectOption[];
}

export function Select({ value, onChange, options }: SelectProps) {
  return (
    <div className="select-wrap">
      <select
        className="input select"
        value={value ?? ''}
        onChange={(e: ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <span className="select-arrow" aria-hidden="true">
        ▾
      </span>
    </div>
  );
}
const INTL: Record<string, string> = { en: 'en-US', ru: 'ru-RU', es: 'es-ES' };

export interface StatCardProps {
  icon?: ReactNode;
  label?: ReactNode;
  value?: string | number | null;
  tone?: string;
}

export function StatCard({ icon, label, value, tone = 'default' }: StatCardProps) {
  const { locale } = useI18n();
  return (
    <div className={`stat-card tone-${tone}`}>
      <div className="stat-icon">{icon}</div>
      <div className="stat-value">{Number(value || 0).toLocaleString(INTL[locale] || INTL.en)}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}
