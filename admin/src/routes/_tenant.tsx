import { createFileRoute, redirect, Outlet, useNavigate, Link, useMatchRoute } from '@tanstack/react-router';
import { getToken, parseToken, clearToken } from '../lib/auth';
import { CreditCard, Palette, LogOut, Wallet } from 'lucide-react';

const NAV_ITEMS = [
  { to: '/passes' as const, label: 'Passes', icon: CreditCard },
  { to: '/themes' as const, label: 'Themes', icon: Palette },
];

function TenantLayout() {
  const navigate = useNavigate();
  const matchRoute = useMatchRoute();

  function handleLogout() {
    clearToken();
    void navigate({ to: '/login' });
  }

  return (
    <div className="flex h-screen flex-col">
      {/* Top navigation */}
      <nav className="sticky top-0 z-20 flex items-center justify-between border-b border-border/60 bg-card/80 px-6 py-3 backdrop-blur-xl">
        <div className="flex items-center gap-8">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10">
              <Wallet className="h-3.5 w-3.5 text-primary" />
            </div>
            <span className="text-sm font-semibold tracking-tight">WalletStudentID</span>
          </div>

          {/* Nav links */}
          <div className="flex items-center gap-1">
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => {
              const isActive = !!matchRoute({ to, fuzzy: true });
              return (
                <Link
                  key={to}
                  to={to}
                  className={[
                    'flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-all',
                    isActive
                      ? 'bg-primary/10 text-primary'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                  ].join(' ')}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </Link>
              );
            })}
          </div>
        </div>

        <button
          onClick={handleLogout}
          className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm text-muted-foreground transition-all hover:bg-accent hover:text-foreground"
        >
          <LogOut className="h-3.5 w-3.5" />
          Logout
        </button>
      </nav>

      {/* Main content */}
      <main className="flex-1 overflow-auto">
        <div className="animate-in-page p-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}

export const Route = createFileRoute('/_tenant')({
  beforeLoad: () => {
    const token = getToken();
    if (!token) throw redirect({ to: '/login' });
    const payload = parseToken(token);
    if (!payload || payload.role !== 'tenant_admin') throw redirect({ to: '/tenants' });
  },
  component: TenantLayout,
});
