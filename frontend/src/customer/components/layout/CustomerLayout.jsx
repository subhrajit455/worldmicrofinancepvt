import { useEffect } from 'react';
import {
  companyGstin,
  customerPageTitle,
  legalName,
  supportLine
} from '../../../shared/config/brand.js';
import { BrandMark } from '../../../shared/components/ui/index.js';

export function CustomerLayout({ children }) {
  useEffect(() => {
    document.title = customerPageTitle;
  }, []);

  const support = supportLine();

  return (
    <div className="flex min-h-screen flex-col bg-bg text-ink">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-[480px] items-center justify-between gap-2 px-4">
          <div className="min-w-0">
            <BrandMark subtitle={companyGstin ? `GSTIN: ${companyGstin}` : undefined} />
          </div>
        </div>
        <div className="h-[3px] w-full bg-accent" aria-hidden="true" />
      </header>

      <main className="mx-auto w-full max-w-[480px] flex-1 px-4 py-6">
        {children}
      </main>

      <footer className="border-t border-border bg-surface">
        <div className="mx-auto max-w-[480px] px-4 py-3 text-center text-[12px] text-text-muted">
          {legalName}
          {support ? ` · Need help? Contact support at ${support}` : ''}
        </div>
      </footer>
    </div>
  );
}
