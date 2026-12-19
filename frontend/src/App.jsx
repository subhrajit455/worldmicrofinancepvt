import { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import CustomerRoutes from './customer/routes.jsx';
import { Spinner, ToastProvider } from './shared/components/ui/index.js';

const AdminRoutes = lazy(() => import('./admin/routes.jsx'));
const PreviewPage = import.meta.env.DEV
  ? lazy(() => import('./shared/preview/PreviewPage.jsx'))
  : null;

function RouteFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-bg text-primary">
      <Spinner size="lg" label="Loading page" />
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Routes>
          {import.meta.env.DEV && PreviewPage && (
            <Route
              path="/_preview"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <PreviewPage />
                </Suspense>
              }
            />
          )}
          <Route
            path="/admin/*"
            element={
              <Suspense fallback={<RouteFallback />}>
                <AdminRoutes />
              </Suspense>
            }
          />
          <Route path="/*" element={<CustomerRoutes />} />
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
