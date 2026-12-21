import { useId, useState } from 'react';
import { AlertCircle, Eye, EyeOff } from 'lucide-react';

const SIZE_CLASSES = {
  customer: 'min-h-[44px] px-3 text-[16px]',
  admin: 'min-h-[36px] px-3 text-[14px]'
};

export function Input({
  label,
  id,
  type = 'text',
  error,
  hint,
  size = 'customer',
  className = '',
  ...props
}) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  const [showPassword, setShowPassword] = useState(false);

  const isPassword = type === 'password';
  const resolvedType = isPassword && showPassword ? 'text' : type;
  const sizeClass = SIZE_CLASSES[size] || SIZE_CLASSES.customer;

  const describedBy = [
    error ? errorId : null,
    !error && hint ? hintId : null
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label
          htmlFor={inputId}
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
        <input
          id={inputId}
          type={resolvedType}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={describedBy || undefined}
          className={[
            'w-full rounded-base bg-surface text-ink placeholder:text-text-muted',
            'border transition-all duration-150 focus:outline-none focus-visible:outline-none',
            error
              ? 'border-failed focus:border-failed focus:ring-4 focus:ring-failed-bg'
              : 'border-border-strong focus:border-primary focus:ring-4 focus:ring-primary-soft',
            'disabled:bg-bg disabled:text-text-muted disabled:cursor-not-allowed',
            sizeClass,
            isPassword ? 'pr-10' : '',
            className
          ]
            .filter(Boolean)
            .join(' ')}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            aria-pressed={showPassword}
            className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-base text-text-muted transition-colors duration-150 hover:bg-bg hover:text-ink"
          >
            {showPassword ? (
              <EyeOff size={18} strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <Eye size={18} strokeWidth={1.5} aria-hidden="true" />
            )}
          </button>
        )}
      </div>
      {error && (
        <p id={errorId} className="flex items-center gap-1.5 text-[12px] text-failed">
          <AlertCircle size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
      {!error && hint && (
        <p id={hintId} className="text-[12px] text-text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
