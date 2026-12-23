import { useId, useRef } from 'react';
import { AlertCircle } from 'lucide-react';

export function OtpCodeInput({
  label = '6-digit verification code',
  value = '',
  onChange,
  error,
  disabled = false
}) {
  const baseId = useId();
  const inputRefs = useRef([]);
  const digits = Array.from({ length: 6 }, (_, index) => value[index] || '');

  function updateAt(index, char) {
    const next = [...digits];
    next[index] = char;
    onChange(next.join(''));
  }

  function handleChange(index, event) {
    const raw = event.target.value.replace(/\D/g, '');
    if (!raw) {
      updateAt(index, '');
      return;
    }

    if (raw.length > 1) {
      const nextValue = raw.slice(0, 6);
      onChange(nextValue);
      const focusIdx = Math.min(nextValue.length, 5);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    updateAt(index, raw);
    if (index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handleKeyDown(index, event) {
    if (event.key === 'Backspace' && !digits[index] && index > 0) {
      event.preventDefault();
      updateAt(index - 1, '');
      inputRefs.current[index - 1]?.focus();
      return;
    }
    if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      inputRefs.current[index - 1]?.focus();
      return;
    }
    if (event.key === 'ArrowRight' && index < 5) {
      event.preventDefault();
      inputRefs.current[index + 1]?.focus();
    }
  }

  function handlePaste(event) {
    event.preventDefault();
    const pasted = event.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) {
      return;
    }
    onChange(pasted);
    const focusIdx = Math.min(pasted.length, 5);
    inputRefs.current[focusIdx]?.focus();
  }

  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={`${baseId}-0`} className="text-[12px] font-medium text-ink">
          {label}
        </label>
      )}
      <div className="grid grid-cols-6 gap-2" onPaste={handlePaste}>
        {digits.map((digit, index) => (
          <input
            key={index}
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            id={`${baseId}-${index}`}
            type="text"
            inputMode="numeric"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            maxLength={1}
            disabled={disabled}
            value={digit}
            aria-label={`Digit ${index + 1} of 6`}
            onChange={(e) => handleChange(index, e)}
            onKeyDown={(e) => handleKeyDown(index, e)}
            className={[
              'h-12 w-full min-w-0 rounded-base border bg-surface text-center font-mono text-[18px] font-semibold text-ink',
              'transition-colors duration-150',
              error
                ? 'border-failed focus:outline-none focus:ring-2 focus:ring-failed focus:border-failed'
                : 'border-border-strong focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary',
              'disabled:bg-bg disabled:text-text-muted disabled:cursor-not-allowed'
            ].join(' ')}
          />
        ))}
      </div>
      {error && (
        <p className="flex items-center gap-1.5 text-[12px] text-failed">
          <AlertCircle size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
