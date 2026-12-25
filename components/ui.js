'use client';

import { useI18n } from './i18n/I18nProvider';

export function Card(/** @type {any} */ { title, subtitle, children, actions, className = '' }) {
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

export function Toggle(/** @type {any} */ { label, hint, checked, onChange, disabled = false }) {
  return (
    <label className={`toggle ${disabled ? 'is-disabled' : ''}`}>
      <span className="toggle-text">
        <span className="toggle-label">{label}</span>
        {hint && <span className="toggle-hint">{hint}</span>}
      </span>
      <input
        type="checkbox"
        checked={Boolean(checked)}
        onChange={(e) => onChange(e.target.checked)}
        disabled={disabled}
      />
      <span className="switch" aria-hidden="true" />
    </label>
  );
}

export function Field(/** @type {any} */ { label, hint, children }) {
  return (
    <div className="field">
      {label && <div className="field-label">{label}</div>}
      {children}
      {hint && <div className="field-hint">{hint}</div>}
    </div>
  );
}

export function TextInput(/** @type {any} */ { value, onChange, placeholder, type = 'text', mono = false }) {
  return (
    <input
      className={`input ${mono ? 'mono' : ''}`}
      type={type}
      value={value ?? ''}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      autoComplete="off"
      spellCheck={false}
    />
  );
}

export function NumberInput(/** @type {any} */ { value, onChange, min, max, step = 1, suffix }) {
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
        onChange={(e) => {
          const v = e.target.value;
          onChange(v === '' ? '' : Number(v));
        }}
      />
      {suffix && <span className="num-suffix">{suffix}</span>}
    </div>
  );
}

export function TextArea(/** @type {any} */ {
  value,
  onChange,
  rows = 5,
  placeholder,
  mono = false,
  textareaRef = null,
  ...rest
}) {
  return (
    <textarea
      ref={textareaRef}
      className={`input textarea ${mono ? 'mono' : ''}`}
      rows={rows}
      value={value ?? ''}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      spellCheck={false}
      {...rest}
    />
  );
}

export function Select(/** @type {any} */ { value, onChange, options }) {
  return (
    <div className="select-wrap">
      <select className="input select" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        {options.map((/** @type {any} */ o) => (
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

/** @type {Record<string, string>} */
const INTL = { en: 'en-US', ru: 'ru-RU', es: 'es-ES' };

export function StatCard(/** @type {any} */ { icon, label, value, tone = 'default' }) {
  const { locale } = useI18n();
  return (
    <div className={`stat-card tone-${tone}`}>
      <div className="stat-icon">{icon}</div>
      <div className="stat-value">{Number(value || 0).toLocaleString(INTL[locale] || INTL.en)}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}
