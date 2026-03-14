import { createFileRoute, redirect, Outlet, useNavigate, Link } from '@tanstack/react-router';
import { getToken, parseToken, clearToken } from '../lib/auth';

function PlatformLayout() {
  const navigate = useNavigate();

  function handleLogout() {
    clearToken();
    void navigate({ to: '/login' });
  }

  return (
    <div className="flex h-screen">
      <aside className="flex w-52 flex-col border-r bg-muted/40">
        <div className="p-4 font-semibold text-sm">WalletStudentID Admin</div>
        <nav className="flex flex-1 flex-col gap-1 px-2">
          <Link
            to="/tenants"
            className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            activeProps={{ className: 'rounded-md px-3 py-2 text-sm font-medium bg-accent text-accent-foreground' }}
          >
            Tenants
          </Link>
          <Link
            to="/jobs"
            className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground"
            activeProps={{ className: 'rounded-md px-3 py-2 text-sm font-medium bg-accent text-accent-foreground' }}
          >
            Bulk Jobs
          </Link>
        </nav>
        <div className="p-2">
          <button
            onClick={handleLogout}
            className="w-full rounded-md px-3 py-2 text-left text-sm text-muted-foreground hover:bg-accent hover:text-accent-foreground"
          >
            Logout
          </button>
        </div>
      </aside>
      <main className="flex-1 overflow-auto p-6">
        <Outlet />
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
