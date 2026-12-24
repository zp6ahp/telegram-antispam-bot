'use client';

import { useI18n } from './I18nProvider';
import { LOCALES, t as translate } from '@/lib/i18n';

/** Переключатель языка интерфейса: English / Русский / Español. */
export default function LanguageSwitcher({ className = '', reloadOnChange = false }) {
  const { locale, setLocale } = useI18n();
  const choose = (next) => {
    setLocale(next);
    if (reloadOnChange && typeof window !== 'undefined') {
      window.location.reload();
    }
  };
  return (
    <div className={`lang-switch ${className}`} role="group" aria-label={translate(locale, 'locale.aria')}>
      {LOCALES.map((loc) => (
        <button
          key={loc}
          type="button"
          className={`lang-btn ${locale === loc ? 'active' : ''}`}
          onClick={() => choose(loc)}
          aria-pressed={locale === loc}
        >
          {translate(locale, `locale.${loc}`)}
        </button>
      ))}
    </div>
  );
}
