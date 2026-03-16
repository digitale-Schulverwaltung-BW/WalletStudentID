import { createFileRoute, redirect, Outlet, useNavigate } from '@tanstack/react-router';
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
        <span className="font-semibold">Admin — Tenant</span>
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
