import { createFileRoute, redirect, Outlet, useNavigate, Link } from '@tanstack/react-router';
import { getToken, parseToken, clearToken } from '../lib/auth';

function TenantLayout() {
  const navigate = useNavigate();

  function handleLogout() {
    clearToken();
    void navigate({ to: '/login' });
  }

  return (
    <div>
      <nav className="flex items-center justify-between p-4 border-b">
        <div className="flex items-center gap-6">
          <span className="font-semibold text-sm">Admin</span>
          <div className="flex items-center gap-4 text-sm">
            <Link
              to="/passes"
              className="text-muted-foreground hover:text-foreground transition-colors [&.active]:text-foreground [&.active]:font-medium"
            >
              Passes
            </Link>
            <Link
              to="/themes"
              className="text-muted-foreground hover:text-foreground transition-colors [&.active]:text-foreground [&.active]:font-medium"
            >
              Themes
            </Link>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          Logout
        </button>
      </nav>
      <main className="p-6">
        <Outlet />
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
