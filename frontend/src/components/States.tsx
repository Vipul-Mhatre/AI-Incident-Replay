import { ReactNode } from 'react';

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="row" style={{ gap: 8 }}>
      <span className="spinner" aria-hidden />
      {label && <span className="muted" style={{ fontSize: 14 }}>{label}</span>}
    </span>
  );
}

export function SkeletonBlock({ height = 16, width = '100%' }: { height?: number; width?: string | number }) {
  return <div className="skeleton" style={{ height, width }} />;
}

export function SkeletonCard() {
  return (
    <div className="panel" style={{ padding: 20 }}>
      <div className="col" style={{ gap: 12 }}>
        <SkeletonBlock height={12} width="30%" />
        <SkeletonBlock height={20} width="70%" />
        <SkeletonBlock height={12} width="45%" />
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div
      className="panel"
      style={{ padding: '48px 24px', textAlign: 'center', display: 'grid', gap: 10, justifyItems: 'center' }}
    >
      <div
        aria-hidden
        style={{
          width: 40,
          height: 40,
          borderRadius: 10,
          border: '1px dashed var(--border-strong)',
          display: 'grid',
          placeItems: 'center',
          color: 'var(--text-3)',
        }}
      >
        ○
      </div>
      <div style={{ fontWeight: 600 }}>{title}</div>
      {description && (
        <div className="muted" style={{ maxWidth: 420, fontSize: 14 }}>
          {description}
        </div>
      )}
      {action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      className="panel"
      style={{
        padding: 24,
        borderColor: 'rgba(239,68,68,0.35)',
        display: 'grid',
        gap: 12,
        justifyItems: 'start',
      }}
      role="alert"
    >
      <span className="badge badge-critical">Error</span>
      <div style={{ fontSize: 14 }}>{message}</div>
      {onRetry && (
        <button className="btn btn-sm" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}