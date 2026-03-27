import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { KeyRound, Wallet, ArrowRight } from 'lucide-react';
import { apiFetch } from '../lib/api-client';
import { setToken, parseToken } from '../lib/auth';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

interface LoginResponse {
  token: string;
  role: 'platform_admin' | 'tenant_admin';
  tenant_id: string | null;
  tenant_slug: string | null;
}

function LoginPage() {
  const navigate = useNavigate();
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const response = await apiFetch<LoginResponse>('/admin/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ key }),
      });
      // Store only the JWT token — the raw key is discarded after this point
      setToken(response.token);
      const payload = parseToken(response.token);
      if (payload?.role === 'platform_admin') {
        await navigate({ to: '/tenants' });
      } else {
        await navigate({ to: '/passes' });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid key');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-sidebar">
      {/* Background decoration */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-40 -top-40 h-96 w-96 rounded-full bg-primary/10 blur-3xl" />
        <div className="absolute -bottom-40 -right-40 h-96 w-96 rounded-full bg-primary/5 blur-3xl" />
        {/* Grid pattern */}
        <div
          className="absolute inset-0 opacity-[0.03]"
          style={{
            backgroundImage: `linear-gradient(rgba(255,255,255,0.1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.1) 1px, transparent 1px)`,
            backgroundSize: '60px 60px',
          }}
        />
      </div>

      <div className="relative z-10 w-full max-w-sm">
        {/* Brand header */}
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/20 shadow-lg shadow-primary/10">
            <Wallet className="h-7 w-7 text-primary" />
          </div>
          <h1 className="text-xl font-semibold text-white">WalletStudentID</h1>
          <p className="mt-1 text-sm text-sidebar-foreground">Admin Dashboard</p>
        </div>

        {/* Login card */}
        <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-6 shadow-2xl backdrop-blur-xl">
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="space-y-2">
              <label htmlFor="key" className="block text-sm font-medium text-white/80">
                API Key
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
                <input
                  id="key"
                  type="password"
                  value={key}
                  onChange={(e) => setKey(e.target.value)}
                  placeholder="Enter your admin key"
                  required
                  autoComplete="current-password"
                  className="flex h-10 w-full rounded-lg border border-white/10 bg-white/[0.06] pl-10 pr-3 py-1 text-sm text-white shadow-sm transition-all placeholder:text-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:border-primary/40"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-lg border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-primary font-medium text-white shadow-lg shadow-primary/25 transition-all hover:bg-primary/90 hover:shadow-xl hover:shadow-primary/20 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none text-sm"
            >
              {loading ? (
                'Signing in...'
              ) : (
                <>
                  Sign in
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </button>
          </form>
        </div>

        <p className="mt-6 text-center text-xs text-sidebar-foreground/60">
          Manage Apple Wallet &amp; Google Wallet student passes
        </p>
      </div>
    </div>
  );
}

export const Route = createFileRoute('/login')({
  component: LoginPage,
});
