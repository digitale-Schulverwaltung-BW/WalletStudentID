import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Palette, Plus, Pencil, Star, Trash2, Copy, Check } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
} from '@/components/ui/dialog';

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
  if (!iso) return '\u2014';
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

  const [deleteOpenFor, setDeleteOpenFor] = useState<string | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  function handleCopyId(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    void navigator.clipboard.writeText(id).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    });
  }

  function handleSetDefault(id: string) {
    setDefaultMutation.mutate(id);
  }

  const themes = data?.themes ?? [];

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div>
      {/* Page header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Themes</h1>
          <p className="mt-1 text-sm text-muted-foreground">Customize how student passes look on Apple and Google Wallet</p>
        </div>
        <Button onClick={handleNew}>
          <Plus className="h-4 w-4" />
          New Theme
        </Button>
      </div>

      {/* Table states */}
      {isLoading ? (
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="flex items-center gap-4 border-b border-border/60 px-5 py-4 last:border-0">
              <div className="skeleton h-4 w-40" />
              <div className="skeleton h-5 w-20" />
              <div className="skeleton h-4 w-24" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">Failed to load themes.</div>
      ) : themes.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-card py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-muted mb-4">
            <Palette className="h-6 w-6 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium text-foreground">No themes yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Create your first theme to customize pass appearance.</p>
          <Button onClick={handleNew} className="mt-4">
            <Plus className="h-4 w-4" />
            Create Theme
          </Button>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/60 bg-muted/40">
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Name</th>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Default</th>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Theme ID</th>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Created</th>
                <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {themes.map((theme) => (
                <tr key={theme.id} onClick={() => { if (deleteOpenFor === null) handleEdit(theme.id); }} className="border-b border-border/40 last:border-0 hover:bg-muted/30 transition-colors cursor-pointer">
                  <td className="px-5 py-3.5">
                    <span className="font-medium">{theme.name}</span>
                    {theme.description && (
                      <p className="text-xs text-muted-foreground mt-0.5">{theme.description}</p>
                    )}
                  </td>
                  <td className="px-5 py-3.5">
                    {theme.isDefault ? (
                      <Badge label="Default" variant="green" />
                    ) : null}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-xs text-muted-foreground">{theme.id}</span>
                      <button
                        onClick={(e) => handleCopyId(e, theme.id)}
                        className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                        title="Copy theme ID"
                      >
                        {copiedId === theme.id
                          ? <Check className="h-3 w-3 text-emerald-600" />
                          : <Copy className="h-3 w-3" />}
                      </button>
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-muted-foreground tabular-nums">
                    {formatDate(theme.createdAt)}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => { e.stopPropagation(); handleEdit(theme.id); }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={(e) => { e.stopPropagation(); handleSetDefault(theme.id); }}
                        disabled={theme.isDefault || setDefaultMutation.isPending}
                      >
                        <Star className="h-3.5 w-3.5" />
                        Set Default
                      </Button>
                      <AlertDialog
                        open={deleteOpenFor === theme.id}
                        onOpenChange={(open) => setDeleteOpenFor(open ? theme.id : null)}
                      >
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-muted-foreground hover:text-destructive"
                            disabled={deleteMutation.isPending}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </AlertDialogTrigger>
                        <AlertDialogContent>
                          <AlertDialogHeader>
                            <AlertDialogTitle>Delete {theme.name}?</AlertDialogTitle>
                            <AlertDialogDescription>
                              This will permanently delete the theme. Passes using this theme will not be affected.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter>
                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => deleteMutation.mutate(theme.id)}
                              disabled={deleteMutation.isPending}
                            >
                              {deleteMutation.isPending ? 'Deleting...' : 'Delete'}
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
