import { Route, Routes } from 'react-router-dom';
import { CustomerLayout } from './components/layout/CustomerLayout.jsx';
import { Card } from '../shared/components/ui/index.js';

function CustomerShellHome() {
  return (
    <Card>
      <h1 className="text-[24px] font-semibold text-ink">
        Pay overdue EMI
      </h1>
      <p className="mt-2 text-[16px] text-text-muted">
        Customer portal shell ready. Loan lookup and OTP verification will be added in Phase 4.
      </p>
    </Card>
  );
}

export default function CustomerRoutes() {
  return (
    <CustomerLayout>
      <Routes>
        <Route path="/" element={<CustomerShellHome />} />
        <Route path="*" element={<CustomerShellHome />} />
      </Routes>
    </CustomerLayout>
  );
}
