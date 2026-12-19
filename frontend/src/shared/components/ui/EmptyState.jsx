import { Button } from './Button.jsx';

export function EmptyState({
  message,
  actionLabel,
  onAction,
  buttonSize = 'admin'
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-base border border-border bg-surface px-4 py-8 text-center">
      <p className="text-[14px] text-text-muted">{message}</p>
      {actionLabel && onAction && (
        <Button variant="secondary" size={buttonSize} onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
}
