'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#070b14',
          color: '#e5e7eb',
          fontFamily: 'system-ui, sans-serif',
        }}
      >
        <div style={{ maxWidth: 420, padding: 24, textAlign: 'center' }}>
          <h1 style={{ fontSize: 22, marginBottom: 12 }}>Something went wrong / Что-то пошло не так</h1>
          <p style={{ opacity: 0.8, lineHeight: 1.5 }}>
            {error?.message || 'Unexpected application error.'}
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 16,
              padding: '10px 18px',
              borderRadius: 8,
              border: 0,
              background: '#3b82f6',
              color: '#fff',
              cursor: 'pointer',
            }}
          >
            Try again / Повторить
          </button>
        </div>
      </body>
    </html>
  );
}
