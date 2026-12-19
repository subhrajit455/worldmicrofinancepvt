import { Loader2 } from 'lucide-react';

const SIZE_MAP = {
  sm: 16,
  md: 20,
  lg: 28
};

export function Spinner({ size = 'md', label = 'Loading', className = '' }) {
  const px = SIZE_MAP[size] || SIZE_MAP.md;

  return (
    <span
      role="status"
      aria-label={label}
      className={`inline-flex items-center justify-center ${className}`}
    >
      <Loader2
        size={px}
        strokeWidth={1.5}
        className="animate-spin text-current"
        aria-hidden="true"
      />
      <span className="sr-only">{label}</span>
    </span>
  );
}
