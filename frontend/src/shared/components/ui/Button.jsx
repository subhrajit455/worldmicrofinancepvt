import { Spinner } from './Spinner.jsx';

const VARIANT_CLASSES = {
  primary:
    'bg-primary text-surface border border-primary hover:bg-primary-hover active:bg-primary-hover',
  secondary:
    'bg-surface text-ink border border-border-strong hover:bg-bg active:bg-bg',
  danger:
    'bg-surface text-failed border border-failed hover:bg-failed-bg active:bg-failed-bg',
  'danger-filled':
    'bg-failed text-surface border border-failed hover:opacity-90 active:opacity-90'
};

const SIZE_CLASSES = {
  customer: 'min-h-[44px] h-11 px-4 text-[16px]',
  admin: 'min-h-[36px] h-9 px-3 text-[14px]'
};

export function Button({
  children,
  type = 'button',
  variant = 'primary',
  size = 'customer',
  loading = false,
  disabled = false,
  fullWidth = false,
  className = '',
  ...props
}) {
  const isDisabled = disabled || loading;
  const variantClass = VARIANT_CLASSES[variant] || VARIANT_CLASSES.primary;
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.customer;

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={[
        'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-base font-medium',
        'transition-colors duration-150 select-none',
        'disabled:opacity-50 disabled:cursor-not-allowed',
        variantClass,
        sizeClass,
        fullWidth ? 'w-full' : '',
        className
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {loading && <Spinner size="sm" label="Working" />}
      {children}
    </button>
  );
}
