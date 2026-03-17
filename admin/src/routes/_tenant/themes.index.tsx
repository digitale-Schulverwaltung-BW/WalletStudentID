import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

// ── Types ─────────────────────────────────────────────────────────────────────

interface ThemeRecord {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  isDefault: boolean;
  status: 'active' | 'archived';
  createdAt: string;
  updatedAt: string;
}

// ── Route ─────────────────────────────────────────────────────────────────────

export const Route = createFileRoute('/_tenant/themes/')({
  component: ThemesPage,
});

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString();
}

// ── Component ─────────────────────────────────────────────────────────────────

function ThemesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ['tenant', 'themes'],
    queryFn: () => apiFetch<{ themes: ThemeRecord[] }>('/admin/api/themes'),
  });

  const setDefaultMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/admin/api/themes/${id}/default`, { method: 'POST' }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['tenant', 'themes'] }),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/admin/api/themes/${id}`, { method: 'DELETE' }),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ['tenant', 'themes'] }),
  });

  function handleNew() {
    void navigate({ to: '/themes/new/edit' });
  }

  function handleEdit(themeId: string) {
    void navigate({ to: '/themes/$themeId/edit', params: { themeId } });
  }

  function handleSetDefault(id: string) {
    setDefaultMutation.mutate(id);
  }

  function handleDelete(id: string) {
    if (window.confirm('Delete this theme?')) {
      deleteMutation.mutate(id);
    }
  }

  const themes = data?.themes ?? [];

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div>
      {/* Page header */}
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold">Themes</h1>
        <Button onClick={handleNew}>New Theme</Button>
      </div>

      {/* Table states */}
      {isLoading ? (
        <div className="text-sm text-muted-foreground">Loading themes...</div>
      ) : error ? (
        <div className="text-sm text-red-600">Failed to load themes.</div>
      ) : themes.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No themes yet. Create your first theme.
        </p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="pb-2 pr-4 font-medium">Name</th>
              <th className="pb-2 pr-4 font-medium">Default</th>
              <th className="pb-2 pr-4 font-medium">Created</th>
              <th className="pb-2 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {themes.map((theme) => (
              <tr key={theme.id} className="border-b last:border-0">
                <td className="py-3 pr-4 font-medium">{theme.name}</td>
                <td className="py-3 pr-4">
                  {theme.isDefault ? (
                    <Badge label="Default" variant="green" />
                  ) : null}
                </td>
                <td className="py-3 pr-4 text-muted-foreground">
                  {formatDate(theme.createdAt)}
                </td>
                <td className="py-3">
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleEdit(theme.id)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleSetDefault(theme.id)}
                      disabled={theme.isDefault || setDefaultMutation.isPending}
                    >
                      Set Default
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => handleDelete(theme.id)}
                      disabled={deleteMutation.isPending}
                    >
                      Delete
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
