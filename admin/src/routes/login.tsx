import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { apiFetch } from '../lib/api-client';
import { setToken, parseToken } from '../lib/auth';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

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
    <div className="min-h-screen flex items-center justify-center bg-background">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Admin Login</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="key">API Key</Label>
              <Input
                id="key"
                type="password"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder="Enter your admin key"
                required
                autoComplete="current-password"
              />
            </div>
            {error && (
              <p className="text-sm text-destructive">{error}</p>
            )}
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? 'Signing in...' : 'Sign in'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

export const Route = createFileRoute('/login')({
  component: LoginPage,
});
