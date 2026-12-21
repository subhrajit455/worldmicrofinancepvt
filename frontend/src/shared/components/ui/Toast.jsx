import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

const ToastContext = createContext(null);

const VARIANT_CONFIG = {
  success: {
    container: 'border-paid bg-paid-bg text-paid',
    icon: CheckCircle2
  },
  error: {
    container: 'border-failed bg-failed-bg text-failed',
    icon: AlertCircle
  },
  info: {
    container: 'border-border bg-surface text-ink',
    icon: Info
  }
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const nextIdRef = useRef(1);

  const timersRef = useRef(new Map());

  const dismiss = useCallback((id) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = useCallback(
    (type, message) => {
      if (!message) {
        return;
      }
      const id = nextIdRef.current;
      nextIdRef.current += 1;

      setToasts((prev) => [...prev, { id, type, message }]);

      if (type !== 'error') {
        const timer = setTimeout(() => {
          dismiss(id);
        }, 4000);
        timersRef.current.set(id, timer);
      }
    },
    [dismiss]
  );

  const api = useMemo(
    () => ({
      success: (message) => push('success', message),
      error: (message) => push('error', message),
      info: (message) => push('info', message),
      dismiss
    }),
    [push, dismiss]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-4 sm:top-4 sm:w-[360px] sm:items-stretch sm:px-0"
      >
        {toasts.map((item) => {
          const config = VARIANT_CONFIG[item.type] || VARIANT_CONFIG.info;
          const Icon = config.icon;
          return (
            <div
              key={item.id}
              role={item.type === 'error' ? 'alert' : 'status'}
              className={`pointer-events-auto flex w-full max-w-[440px] items-start gap-2.5 rounded-base border px-3 py-2.5 text-[14px] shadow-modal ${config.container}`}
            >
              <Icon size={20} strokeWidth={1.5} className="mt-0.5 shrink-0" aria-hidden="true" />
              <p className="min-w-0 flex-1 break-words">{item.message}</p>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Dismiss notification"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-base text-current hover:opacity-75"
              >
                <X size={16} strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
}
