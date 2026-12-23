const STATUS_STYLES = {
  paid: {
    label: 'Paid',
    classes: 'bg-paid-bg text-paid'
  },
  failed: {
    label: 'Failed',
    classes: 'bg-failed-bg text-failed'
  },
  pending: {
    label: 'Pending',
    classes: 'bg-pending-bg text-pending'
  },
  expired: {
    label: 'Expired',
    classes: 'border border-border text-text-muted'
  },
  review: {
    label: 'Needs review',
    classes: 'bg-pending-bg text-pending'
  }
};

export function Badge({ status = 'pending', label, className = '' }) {
  const key = String(status).toLowerCase();
  const config = STATUS_STYLES[key] || STATUS_STYLES.pending;

  return (
    <span
      className={`inline-flex items-center rounded-base px-2 py-0.5 text-[12px] font-medium leading-tight ${config.classes} ${className}`}
    >
      {label || config.label}
    </span>
  );
}
