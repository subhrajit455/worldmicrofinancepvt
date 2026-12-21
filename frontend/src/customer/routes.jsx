import { Navigate, Route, Routes } from 'react-router-dom';
import { useEffect } from 'react';
import { ErrorBoundary } from '../shared/components/ErrorBoundary.jsx';
import { CustomerLayout } from './components/layout/CustomerLayout.jsx';
import { LoanLookupPage } from './pages/LoanLookupPage.jsx';
import { VerifyOtpPage } from './pages/VerifyOtpPage.jsx';
import { PaymentSummaryPage } from './pages/PaymentSummaryPage.jsx';
import { ResultPage } from './pages/ResultPage.jsx';
import { NotFoundPage } from './pages/NotFoundPage.jsx';
import { registerPayInterceptor } from './services/registerPayInterceptor.js';
import { usePaySessionStore } from './store/paySessionStore.js';

registerPayInterceptor();

export default function CustomerRoutes() {
  const loanNumber = usePaySessionStore((s) => s.loanNumber);

  useEffect(() => {
    document.title = 'Pay overdue EMI | World Micro Finance';
  }, []);

  return (
    <ErrorBoundary buttonSize="customer">
      <CustomerLayout>
        <Routes>
          <Route path="/" element={<LoanLookupPage />} />
          <Route
            path="/verify"
            element={
              loanNumber ? (
                <VerifyOtpPage />
              ) : (
                <Navigate to="/" replace />
              )
            }
          />
          <Route path="/summary" element={<PaymentSummaryPage />} />
          <Route path="/result/:orderId" element={<ResultPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </CustomerLayout>
    </ErrorBoundary>
  );
}
