import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  CalendarDays,
  Clock,
  CreditCard,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Shield,
  User,
  Users,
  X
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore.js';
import { useAwaitingCountStore } from '../../store/awaitingCountStore.js';
import { BrandMark, Button } from '../../../shared/components/ui/index.js';
import { companyGstin } from '../../../shared/config/brand.js';

const PRIMARY_NAV = [
  { label: 'Dashboard', to: '/admin', icon: LayoutDashboard, exact: true },
  { label: 'To update', to: '/admin/updates', icon: Clock },
  { label: 'Customers', to: '/admin/customers', icon: Users },
  { label: 'Monthly Tracking', to: '/admin/tracking', icon: CalendarDays },
  { label: 'Payments', to: '/admin/payments', icon: CreditCard },
  { label: 'Reports', to: '/admin/reports', icon: FileText },
  { label: 'Account', to: '/admin/account', icon: User }
];

const SUPERADMIN_NAV = [
  { label: 'Charge Settings', to: '/admin/charges', icon: Settings },
  { label: 'Staff', to: '/admin/staff', icon: Shield },
  { label: 'Activity Log', to: '/admin/activity-log', icon: Activity }
];

function SidebarContent({ currentPath, role, mustChangePassword, awaitingCount }) {
  function renderLink(item) {
    const Icon = item.icon;
    const isActive = item.exact
      ? currentPath === item.to || currentPath === `${item.to}/`
      : currentPath === item.to || currentPath.startsWith(`${item.to}/`);
    const showBadge = item.to === '/admin/updates' && awaitingCount > 0;
    const badgeLabel = awaitingCount > 99 ? '99+' : String(awaitingCount);

    return (
      <Link
        key={item.to}
        to={item.to}
        className={[
          'flex min-h-[44px] items-center justify-between gap-2 rounded-base px-3 py-2 text-[14px] transition-colors duration-150',
          isActive
            ? 'bg-primary-soft font-medium text-primary'
            : 'text-ink hover:bg-bg'
        ].join(' ')}
      >
        <span className="flex min-w-0 items-center gap-3">
          <Icon size={20} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{item.label}</span>
        </span>
        {showBadge && (
          <span className="inline-flex shrink-0 items-center rounded-base border border-border bg-bg px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink">
            {badgeLabel}
          </span>
        )}
      </Link>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-14 items-center px-4 py-2">
        <BrandMark subtitle={companyGstin ? `GSTIN: ${companyGstin}` : undefined} />
      </div>
      <div className="h-[3px] w-full bg-accent" aria-hidden="true" />
      {!mustChangePassword && (
        <nav aria-label="Admin navigation" className="flex-1 overflow-y-auto px-3 py-4">
          <div className="flex flex-col gap-1">{PRIMARY_NAV.map(renderLink)}</div>
          {role === 'superadmin' && (
            <div className="mt-6 border-t border-border pt-4">
              <p className="mb-2 px-3 text-[12px] font-medium text-text-muted">
                SuperAdmin
              </p>
              <div className="flex flex-col gap-1">{SUPERADMIN_NAV.map(renderLink)}</div>
            </div>
          )}
        </nav>
      )}
    </div>
  );
}

export function AdminLayout({ title = 'Admin Portal', children }) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const role = useAuthStore((s) => s.role);
  const roleLabel = role === 'superadmin' ? 'Super admin' : 'Staff';
  const mustChangePassword = useAuthStore((s) => s.mustChangePassword);
  const logout = useAuthStore((s) => s.logout);
  const awaitingCount = useAwaitingCountStore((s) => s.count);
  const refreshAwaitingCount = useAwaitingCountStore((s) => s.refreshCount);

  useEffect(() => {
    if (!user || mustChangePassword) {
      return undefined;
    }

    refreshAwaitingCount();

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        refreshAwaitingCount();
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [user, mustChangePassword, refreshAwaitingCount]);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerOpen) {
      return undefined;
    }

    function onKeyDown(event) {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
      }
    }

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  async function handleLogout() {
    setSigningOut(true);
    try {
      await logout();
      navigate('/admin/login', { replace: true });
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="flex min-h-screen bg-bg text-ink">
      <aside className="hidden w-[240px] shrink-0 border-r border-border bg-surface lg:sticky lg:top-0 lg:block lg:h-screen">
        <SidebarContent
          currentPath={location.pathname}
          role={role}
          mustChangePassword={mustChangePassword}
          awaitingCount={awaitingCount}
        />
      </aside>

      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-backdrop lg:hidden"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setDrawerOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation menu"
            className="relative flex h-full w-[260px] max-w-[85vw] flex-col border-r border-border bg-surface"
          >
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-base text-text-muted hover:bg-bg hover:text-ink"
            >
              <X size={20} strokeWidth={1.5} aria-hidden="true" />
            </button>
            <SidebarContent
              currentPath={location.pathname}
              role={role}
              mustChangePassword={mustChangePassword}
              awaitingCount={awaitingCount}
            />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-border bg-surface">
          <div className="flex min-h-14 items-center justify-between gap-3 px-4 py-1.5 lg:px-6">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open navigation menu"
                className="inline-flex h-11 w-11 items-center justify-center rounded-base text-ink hover:bg-bg lg:hidden"
              >
                <Menu size={20} strokeWidth={1.5} aria-hidden="true" />
              </button>
              <div className="min-w-0 lg:hidden">
                <BrandMark subtitle={companyGstin ? `GSTIN: ${companyGstin}` : undefined} />
              </div>
              <h1 className="hidden truncate text-[16px] font-semibold text-ink lg:block lg:text-[20px]">
                {title}
              </h1>
            </div>
            {user && (
              <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                <div className="hidden text-right sm:block">
                  {(user.name || '').trim().toLowerCase().replace(/\s+/g, '') ===
                  roleLabel.toLowerCase().replace(/\s+/g, '') ? (
                    <p className="text-[13px] font-medium leading-tight text-ink">{roleLabel}</p>
                  ) : (
                    <>
                      <p className="text-[13px] font-medium leading-tight text-ink">{user.name}</p>
                      <p className="text-[12px] leading-tight text-text-muted">{roleLabel}</p>
                    </>
                  )}
                </div>
                <Button
                  variant="secondary"
                  size="admin"
                  loading={signingOut}
                  onClick={handleLogout}
                >
                  <LogOut size={16} strokeWidth={1.5} aria-hidden="true" />
                  <span className="hidden sm:inline">Sign out</span>
                </Button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
