import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Activity, CalendarDays, LogOut, Menu, Settings, Shield, User, Users, X } from 'lucide-react';
import { useAuthStore } from '../../store/authStore.js';
import { Button } from '../../../shared/components/ui/index.js';

const PRIMARY_NAV = [
  { label: 'Customers', to: '/admin/customers', icon: Users },
  { label: 'Monthly Tracking', to: '/admin/tracking', icon: CalendarDays },
  { label: 'Account', to: '/admin/account', icon: User }
];

const SUPERADMIN_NAV = [
  { label: 'Charge Settings', to: '/admin/charges', icon: Settings },
  { label: 'Staff', to: '/admin/staff', icon: Shield },
  { label: 'Activity Log', to: '/admin/activity-log', icon: Activity }
];

function SidebarContent({ currentPath, role, mustChangePassword }) {
  function renderLink(item) {
    const Icon = item.icon;
    const isActive =
      currentPath === item.to || currentPath.startsWith(`${item.to}/`);

    return (
      <Link
        key={item.to}
        to={item.to}
        className={[
          'flex min-h-[44px] items-center gap-3 rounded-base px-3 py-2 text-[14px] transition-colors duration-150',
          isActive
            ? 'bg-primary-soft font-medium text-primary'
            : 'text-ink hover:bg-bg'
        ].join(' ')}
      >
        <Icon size={20} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
        <span>{item.label}</span>
      </Link>
    );
  }

  return (
    <div className="flex h-full flex-col">
      <div className="h-[2px] w-full bg-accent" aria-hidden="true" />
      <div className="flex h-14 items-center border-b border-border px-4">
        <span className="text-[16px] font-semibold text-ink">Recovery Admin</span>
      </div>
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
  const mustChangePassword = useAuthStore((s) => s.mustChangePassword);
  const logout = useAuthStore((s) => s.logout);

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
      <aside className="hidden w-[240px] shrink-0 border-r border-border bg-surface lg:block">
        <SidebarContent
          currentPath={location.pathname}
          role={role}
          mustChangePassword={mustChangePassword}
        />
      </aside>

      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-ink/40 lg:hidden"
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
            />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-border bg-surface">
          <div className="flex h-14 items-center justify-between gap-3 px-4 lg:px-6">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                aria-label="Open navigation menu"
                className="inline-flex h-11 w-11 items-center justify-center rounded-base text-ink hover:bg-bg lg:hidden"
              >
                <Menu size={20} strokeWidth={1.5} aria-hidden="true" />
              </button>
              <h1 className="truncate text-[16px] font-semibold text-ink lg:text-[20px]">
                {title}
              </h1>
            </div>
            {user && (
              <div className="flex shrink-0 items-center gap-2 sm:gap-3">
                <div className="hidden text-right sm:block">
                  <p className="text-[13px] font-medium leading-tight text-ink">{user.name}</p>
                  <p className="text-[12px] leading-tight text-text-muted">
                    {user.role === 'superadmin' ? 'SuperAdmin' : 'Staff'}
                  </p>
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
