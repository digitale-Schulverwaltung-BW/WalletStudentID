import { createFileRoute, redirect, Outlet, useNavigate, Link, useMatchRoute } from '@tanstack/react-router';
import { getToken, parseToken, clearToken } from '../lib/auth';
import { Building2, Layers, LogOut, Wallet } from 'lucide-react';

const NAV_ITEMS = [
  { to: '/tenants' as const, label: 'Tenants', icon: Building2 },
  { to: '/jobs' as const, label: 'Bulk Jobs', icon: Layers },
];

function PlatformLayout() {
  const navigate = useNavigate();
  const matchRoute = useMatchRoute();

  function handleLogout() {
    clearToken();
    void navigate({ to: '/login' });
  }

  return (
    <div className="flex h-screen">
      {/* Dark sidebar */}
      <aside className="flex w-60 flex-col bg-sidebar">
        {/* Brand */}
        <div className="flex items-center gap-3 px-5 py-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/20">
            <Wallet className="h-4 w-4 text-primary" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">WalletStudentID</p>
            <p className="text-[11px] text-sidebar-foreground">Platform Admin</p>
          </div>
        </div>

        {/* Separator */}
        <div className="mx-4 border-t border-white/10" />

        {/* Navigation */}
        <nav className="flex flex-1 flex-col gap-1 px-3 pt-4">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
            const isActive = !!matchRoute({ to, fuzzy: true });
            return (
              <Link
                key={to}
                to={to}
                className={[
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all',
                  isActive
                    ? 'bg-sidebar-active/15 text-white shadow-sm'
                    : 'text-sidebar-foreground hover:bg-sidebar-hover hover:text-white',
                ].join(' ')}
              >
                <Icon className={['h-4 w-4', isActive ? 'text-primary' : ''].join(' ')} />
                {label}
              </Link>
            );
          })}
        </nav>

        {/* Footer */}
        <div className="px-3 pb-4">
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground transition-all hover:bg-sidebar-hover hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-auto">
        <div className="animate-in-page p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

export const Route = createFileRoute('/_platform')({
  beforeLoad: () => {
    const token = getToken();
    if (!token) throw redirect({ to: '/login' });
    const payload = parseToken(token);
    if (!payload || payload.role !== 'platform_admin') throw redirect({ to: '/passes' });
  },
  component: PlatformLayout,
});
