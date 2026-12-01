import type { ReactNode } from 'react';

export function Loading({ text = 'Loading…' }: { text?: string }) {
  return <div className="loading">{text}</div>;
}

export function Empty({ text }: { text: string }) {
  return <div className="empty">{text}</div>;
}

/** A coloured message box. tone decides the colour. */
export function Message({ tone, children }: { tone: 'info' | 'warning' | 'error' | 'success'; children: ReactNode }) {
  return (
    <div className={`message ${tone}`} role={tone === 'error' ? 'alert' : undefined}>
      {children}
    </div>
  );
}

/** Standard error box with an optional "Try again" button. */
export function ErrorMessage({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <Message tone="error">
      {error}
      {onRetry && (
        <button style={{ marginLeft: 12, height: 26 }} onClick={onRetry}>
          Try again
        </button>
      )}
    </Message>
  );
}
