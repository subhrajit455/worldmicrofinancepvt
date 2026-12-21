import { useId } from 'react';
import { AlertCircle, ChevronDown } from 'lucide-react';

const SIZE_CLASSES = {
  customer: 'min-h-[44px] pl-3 pr-9 text-[16px]',
  admin: 'min-h-[36px] pl-3 pr-9 text-[14px]'
};

export function Select({
  label,
  id,
  error,
  options = [],
  size = 'customer',
  className = '',
  children,
  ...props
}) {
  const generatedId = useId();
  const selectId = id || generatedId;
  const errorId = `${selectId}-error`;
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.customer;

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label
          htmlFor={selectId}
          className={
            size === 'admin'
              ? 'text-[12px] font-medium text-ink'
              : 'text-[14px] font-medium text-ink'
          }
        >
          {label}
        </label>
      )}
      <div className="relative">
        <select
          id={selectId}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errorId : undefined}
          className={[
            'w-full appearance-none rounded-base bg-surface text-ink',
            'border transition-all duration-150 focus:outline-none focus-visible:outline-none',
            error
              ? 'border-failed focus:border-failed focus:ring-4 focus:ring-failed-bg'
              : 'border-border-strong focus:border-primary focus:ring-4 focus:ring-primary-soft',
            'disabled:bg-bg disabled:text-text-muted disabled:cursor-not-allowed',
            sizeClass,
            className
          ]
            .filter(Boolean)
            .join(' ')}
          {...props}
        >
          {children ||
            options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
        </select>
        <ChevronDown
          size={20}
          strokeWidth={1.5}
          className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-text-muted"
          aria-hidden="true"
        />
      </div>
      {error && (
        <p id={errorId} className="flex items-center gap-1.5 text-[12px] text-failed">
          <AlertCircle size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
