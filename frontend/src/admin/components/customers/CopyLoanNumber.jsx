import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useToast } from '../../../shared/components/ui/index.js';

async function copyTextToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for restricted clipboard contexts
    }
  }

  if (typeof document === 'undefined') {
    return false;
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    document.body.removeChild(textarea);
  }
  return copied;
}

export function CopyLoanNumber({ loanNumber, className = 'text-[13px] text-ink' }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function handleCopy(event) {
    event.preventDefault();
    event.stopPropagation();

    const ok = await copyTextToClipboard(loanNumber);
    if (!ok) {
      toast.error('Unable to copy loan number.');
      return;
    }

    setCopied(true);
    toast.success(`Copied ${loanNumber}`);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      setCopied(false);
    }, 1500);
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title="Click to copy loan number"
      aria-label={`Copy loan number ${loanNumber}`}
      className={[
        'inline-flex items-center gap-1.5 rounded-base px-1.5 py-0.5 -mx-1.5 font-mono transition-colors hover:bg-primary-soft hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        className
      ].join(' ')}
    >
      <span>{loanNumber}</span>
      {copied ? (
        <Check size={13} strokeWidth={2} className="shrink-0 text-paid" aria-hidden="true" />
      ) : (
        <Copy size={13} strokeWidth={1.75} className="shrink-0 text-text-muted" aria-hidden="true" />
      )}
    </button>
  );
}
