import { createFileRoute, redirect, Outlet, useNavigate } from '@tanstack/react-router';
import { getToken, parseToken, clearToken } from '../lib/auth';

function PlatformLayout() {
  const navigate = useNavigate();

  function handleLogout() {
    clearToken();
    void navigate({ to: '/login' });
  }

  return (
    <div>
      <nav className="flex items-center justify-between p-4 border-b">
        <span className="font-semibold">Admin — Platform</span>
        <button
          onClick={handleLogout}
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          Logout
        </button>
      </nav>
      <Outlet />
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
