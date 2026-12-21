import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ErrorBoundary } from '../shared/components/ErrorBoundary.jsx';
import { Button, Card, Spinner } from '../shared/components/ui/index.js';
import { adminPageTitle } from '../shared/config/brand.js';
import { AdminLayout } from './components/layout/AdminLayout.jsx';
import AccountPage from './pages/AccountPage.jsx';
import ActivityLogPage from './pages/ActivityLogPage.jsx';
import BulkUploadPage from './pages/BulkUploadPage.jsx';
import ChangePasswordPage from './pages/ChangePasswordPage.jsx';
import ChargeSettingsPage from './pages/ChargeSettingsPage.jsx';
import CustomerDetailPage from './pages/CustomerDetailPage.jsx';
import CustomerFormPage from './pages/CustomerFormPage.jsx';
import CustomersPage from './pages/CustomersPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import MonthlyTrackingPage from './pages/MonthlyTrackingPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import PaymentDetailPage from './pages/PaymentDetailPage.jsx';
import PaymentsPage from './pages/PaymentsPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import StaffPage from './pages/StaffPage.jsx';
import UpdatesPage from './pages/UpdatesPage.jsx';
import { registerAuthInterceptor, setAuthNavigator } from './services/registerAuthInterceptor.js';
import { useAuthStore } from './store/authStore.js';

registerAuthInterceptor();

function NotAllowedPage() {
  const navigate = useNavigate();

  return (
    <div className="mx-auto max-w-[440px]">
      <Card>
        <h2 className="text-[16px] font-semibold text-ink">Access not allowed</h2>
        <p className="mt-2 text-[14px] text-text-muted">
          You do not have permission to view this page.
        </p>
        <div className="mt-4">
          <Button size="admin" onClick={() => navigate('/admin/account')}>
            Go to Account
          </Button>
        </div>
      </Card>
    </div>
  );
}

function RequireAuth({ title, requireSuperAdmin = false, children }) {
  const location = useLocation();
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const mustChangePassword = useAuthStore((s) => s.mustChangePassword);

  if (!user) {
    return (
      <Navigate
        to="/admin/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  }

  if (mustChangePassword && location.pathname !== '/admin/change-password') {
    return <Navigate to="/admin/change-password" replace />;
  }

  return (
    <AdminLayout title={title}>
      {requireSuperAdmin && role !== 'superadmin' ? <NotAllowedPage /> : children}
    </AdminLayout>
  );
}

export default function AdminRoutes() {
  const navigate = useNavigate();
  const location = useLocation();
  const loading = useAuthStore((s) => s.loading);
  const user = useAuthStore((s) => s.user);
  const mustChangePassword = useAuthStore((s) => s.mustChangePassword);
  const fetchMe = useAuthStore((s) => s.fetchMe);

  useEffect(() => {
    setAuthNavigator(navigate);
  }, [navigate]);

  useEffect(() => {
    document.title = adminPageTitle;
  }, []);

  useEffect(() => {
    fetchMe();
  }, [fetchMe]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg text-primary">
        <Spinner size="lg" label="Checking session" />
      </div>
    );
  }

  return (
    <ErrorBoundary buttonSize="admin">
      <Routes>
      <Route
        path="/"
        element={
          <RequireAuth title="Dashboard">
            <DashboardPage />
          </RequireAuth>
        }
      />
      <Route
        path="/login"
        element={
          user ? (
            <Navigate
              to={
                mustChangePassword
                  ? '/admin/change-password'
                  : location.state?.from || '/admin'
              }
              replace
            />
          ) : (
            <LoginPage />
          )
        }
      />
      <Route
        path="/change-password"
        element={
          <RequireAuth title="Change password">
            <ChangePasswordPage />
          </RequireAuth>
        }
      />
      <Route
        path="/customers"
        element={
          <RequireAuth title="Customers">
            <CustomersPage />
          </RequireAuth>
        }
      />
      <Route
        path="/customers/new"
        element={
          <RequireAuth title="Add customer">
            <CustomerFormPage />
          </RequireAuth>
        }
      />
      <Route
        path="/customers/upload"
        element={
          <RequireAuth title="Bulk upload customers">
            <BulkUploadPage />
          </RequireAuth>
        }
      />
      <Route
        path="/customers/:id"
        element={
          <RequireAuth title="Customer detail">
            <CustomerDetailPage />
          </RequireAuth>
        }
      />
      <Route
        path="/customers/:id/edit"
        element={
          <RequireAuth title="Edit customer">
            <CustomerFormPage />
          </RequireAuth>
        }
      />
      <Route
        path="/updates"
        element={
          <RequireAuth title="To update">
            <UpdatesPage />
          </RequireAuth>
        }
      />
      <Route
        path="/tracking"
        element={
          <RequireAuth title="Monthly Tracking">
            <MonthlyTrackingPage />
          </RequireAuth>
        }
      />
      <Route
        path="/payments"
        element={
          <RequireAuth title="Payments">
            <PaymentsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/payments/:id"
        element={
          <RequireAuth title="Payment detail">
            <PaymentDetailPage />
          </RequireAuth>
        }
      />
      <Route
        path="/reports"
        element={
          <RequireAuth title="Reports">
            <ReportsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/charges"
        element={
          <RequireAuth title="Charge Settings" requireSuperAdmin>
            <ChargeSettingsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/account"
        element={
          <RequireAuth title="Account">
            <AccountPage />
          </RequireAuth>
        }
      />
      <Route
        path="/staff"
        element={
          <RequireAuth title="Staff" requireSuperAdmin>
            <StaffPage />
          </RequireAuth>
        }
      />
      <Route
        path="/activity-log"
        element={
          <RequireAuth title="Activity Log" requireSuperAdmin>
            <ActivityLogPage />
          </RequireAuth>
        }
      />
      <Route
        path="*"
        element={
          user && !mustChangePassword ? (
            <AdminLayout title="Page not found">
              <NotFoundPage />
            </AdminLayout>
          ) : (
            <NotFoundPage />
          )
        }
      />
    </Routes>
    </ErrorBoundary>
  );
}
