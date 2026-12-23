const STATUS_MAP = {
  active: {
    label: 'Active',
    className: 'bg-paid-bg text-paid'
  },
  closed: {
    label: 'Closed',
    className: 'border border-border bg-bg text-text-muted'
  },
  inactive: {
    label: 'Inactive',
    className: 'bg-failed-bg text-failed'
  }
};

export function CustomerStatusBadge({ status, isActive }) {
  const key = status || (isActive === false ? 'inactive' : 'active');
  const config = STATUS_MAP[key] || STATUS_MAP.active;

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-base px-2.5 py-0.5 text-[12px] font-medium ${config.className}`}
    >
      {config.label}
    </span>
  );
}
