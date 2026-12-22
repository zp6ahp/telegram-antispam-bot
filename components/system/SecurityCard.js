'use client';

import { Card } from '../ui';
import { formatDateTime } from './shared';

export default function SecurityCard({ system }) {
  return (
    <Card title="🛡️ Безопасность">
      <ul className="security-list">
        <li>
          Токен бота и секреты хранятся в зашифрованном виде (AES-256-GCM). Ключ выводится из{' '}
          <code>CONFIG_ENCRYPTION_KEY</code> / <code>SESSION_SECRET</code>, а если они не заданы —
          из токена Redis REST (он уже обязателен в переменных окружения). Дамп одного Redis без
          переменных окружения секретов не раскрывает.
        </li>
        <li>
          Секретные поля работают «только на запись»: API возвращает лишь флаги «задан» и
          источник, после сохранения поля очищаются, значения не попадают в ответы и логи.
        </li>
        <li>
          Пароль хранится как scrypt-хэш; смена пароля увеличивает версию авторизации и завершает
          остальные сессии. Права администратора и доступ к чатам проверяются по текущей
          конфигурации на каждом запросе, а не берутся из cookie.
        </li>
        <li>
          Ответы API отдаются с <code>Cache-Control: no-store</code>; вход и первичная настройка
          ограничены по числу попыток с одного IP.
        </li>
      </ul>
      <div className="field-hint">
        Обновлено:{' '}
        {system.updatedAt ? `${formatDateTime(system.updatedAt)} (${system.updatedBy || '—'})` : '—'}
      </div>
    </Card>
  );
}
