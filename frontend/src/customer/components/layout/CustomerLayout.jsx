import { Lock } from 'lucide-react';

export function CustomerLayout({ children }) {
  return (
    <div className="flex min-h-screen flex-col bg-bg text-ink">
      <header className="border-b border-border bg-surface">
        <div className="h-[2px] w-full bg-accent" aria-hidden="true" />
        <div className="mx-auto flex h-14 max-w-[480px] items-center justify-between gap-2 px-4">
          <span className="truncate text-[16px] font-semibold text-ink">
            Auto-Pay Recovery
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] text-text-muted">
            <Lock size={14} strokeWidth={1.5} aria-hidden="true" />
            <span>Secured by Razorpay</span>
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[480px] flex-1 px-4 py-6">
        {children}
      </main>

      <footer className="border-t border-border bg-surface">
        <div className="mx-auto max-w-[480px] px-4 py-3 text-center text-[12px] text-text-muted">
          Need help? Contact support at support@xyz.in
        </div>
      </footer>
    </div>
  );
}
