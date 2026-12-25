'use client';

import { useEffect, useRef, useState } from 'react';
import { useI18n } from './I18nProvider';
import { t as translate } from '@/lib/i18n/client';

const MENU_LOCALES = ['en', 'es', 'ru'];

/**
 * Компактный переключатель языка: кнопка с кратким кодом (EN/RU/ES)
 * и выпадающий список языков под ней той же ширины.
 */
export interface LanguageSwitcherProps {
  className?: string;
  reloadOnChange?: boolean;
}

export default function LanguageSwitcher({ className = '', reloadOnChange = false }: LanguageSwitcherProps) {
  const { locale, setLocale } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const choose = (next: string) => {
    setOpen(false);
    setLocale(next);
    if (reloadOnChange && typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  const currentName = translate(locale, `locale.${locale}`);
  const ariaLabel = `${locale.toUpperCase()} — ${translate(locale, 'locale.aria')}: ${currentName}`;

  return (
    <div
      ref={rootRef}
      className={`lang-picker ${open ? 'open' : ''} ${className}`.trim()}
    >
      <button
        type="button"
        className="lang-trigger"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        title={currentName}
      >
        <span className="lang-code">{locale.toUpperCase()}</span>
        <span className="lang-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && (
        <div className="lang-menu" role="listbox" aria-label={translate(locale, 'locale.aria')}>
          {MENU_LOCALES.map((loc) => (
            <button
              key={loc}
              type="button"
              role="option"
              aria-selected={locale === loc}
              className={`lang-option ${locale === loc ? 'active' : ''}`}
              onClick={() => choose(loc)}
              aria-label={translate(locale, `locale.${loc}`)}
              title={translate(locale, `locale.${loc}`)}
            >
              <span className="lang-option-name">{loc.toUpperCase()}</span>
              {locale === loc && (
                <span className="lang-check" aria-hidden="true">
                  ✓
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
