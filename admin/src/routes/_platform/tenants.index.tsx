import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus, Pencil, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogClose,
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

interface Tenant {
  id: string;
  name: string;
  slug: string;
  activePassCount: number;
  appleCertDaysRemaining: number | null;
}

interface TenantsResponse {
  tenants: Tenant[];
}

function certBadgeProps(days: number | null): { label: string; variant: 'green' | 'yellow' | 'red' | 'neutral' } {
  if (days === null) return { label: 'No cert', variant: 'neutral' };
  if (days > 60) return { label: `Apple \u2022 ${days}d`, variant: 'green' };
  if (days > 30) return { label: `Apple \u2022 ${days}d`, variant: 'yellow' };
  return { label: `Apple \u2022 ${days}d`, variant: 'red' };
}

function TenantsPage() {
  const queryClient = useQueryClient();
  const [createName, setCreateName] = useState('');
  const [createSlug, setCreateSlug] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState('');

  const { data, isPending, error } = useQuery({
    queryKey: ['admin', 'tenants'],
    queryFn: () => apiFetch<TenantsResponse>('/admin/api/tenants'),
  });

  const createMutation = useMutation({
    mutationFn: (body: { name: string; slug: string }) =>
      apiFetch('/admin/api/tenants', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'tenants'] });
      setCreateOpen(false);
      setCreateName('');
      setCreateSlug('');
    },
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      apiFetch(`/admin/api/tenants/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'tenants'] });
      setRenameId(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch(`/admin/api/tenants/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'tenants'] });
    },
  });

  if (isPending) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="skeleton h-8 w-32" />
          <div className="skeleton h-9 w-36" />
        </div>
        <div className="rounded-xl border border-border bg-card shadow-sm">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="flex items-center gap-4 border-b border-border/60 px-5 py-4 last:border-0">
              <div className="skeleton h-4 w-40" />
              <div className="skeleton h-4 w-20" />
              <div className="skeleton h-5 w-24" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (error) return <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error.message}</div>;

  const tenants = data?.tenants ?? [];

  return (
    <div>
      {/* Page header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Tenants</h1>
          <p className="mt-1 text-sm text-muted-foreground">Manage organizations and their credentials</p>
        </div>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="h-4 w-4" />
              Create Tenant
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Tenant</DialogTitle>
            </DialogHeader>
            <div className="grid gap-4 py-2">
              <div className="grid gap-2">
                <Label>Name</Label>
                <Input
                  placeholder="Acme University"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                />
              </div>
              <div className="grid gap-2">
                <Label>Slug</Label>
                <Input
                  placeholder="acme-university"
                  value={createSlug}
                  onChange={(e) => setCreateSlug(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">Cancel</Button>
              </DialogClose>
              <Button
                onClick={() => createMutation.mutate({ name: createName, slug: createSlug })}
                disabled={createMutation.isPending || !createName || !createSlug}
              >
                {createMutation.isPending ? 'Creating...' : 'Create'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {tenants.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-card py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-muted mb-4">
            <Building2 className="h-6 w-6 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium text-foreground">No tenants yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Create your first tenant to get started.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/60 bg-muted/40">
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Name</th>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Active Passes</th>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Cert Health</th>
                <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Actions</th>
              </tr>
            </thead>
            <tbody>
              {tenants.map((tenant) => {
                const badge = certBadgeProps(tenant.appleCertDaysRemaining);
                return (
                  <tr key={tenant.id} className="border-b border-border/40 last:border-0 hover:bg-muted/30 transition-colors">
                    <td className="px-5 py-3.5">
                      <Link
                        to="/tenants/$tenantId"
                        params={{ tenantId: tenant.id }}
                        className="font-medium text-foreground hover:text-primary transition-colors"
                      >
                        {tenant.name}
                      </Link>
                      <p className="text-xs text-muted-foreground mt-0.5">{tenant.slug}</p>
                    </td>
                    <td className="px-5 py-3.5">
                      <span className="font-medium tabular-nums">{tenant.activePassCount}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge label={badge.label} variant={badge.variant} />
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end gap-1">
                        {/* Rename */}
                        <Dialog
                          open={renameId === tenant.id}
                          onOpenChange={(open) => {
                            if (open) {
                              setRenameId(tenant.id);
                              setRenameName(tenant.name);
                            } else {
                              setRenameId(null);
                            }
                          }}
                        >
                          <DialogTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground">
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          </DialogTrigger>
                          <DialogContent>
                            <DialogHeader>
                              <DialogTitle>Rename Tenant</DialogTitle>
                            </DialogHeader>
                            <div className="grid gap-2 py-2">
                              <Label>Name</Label>
                              <Input
                                value={renameName}
                                onChange={(e) => setRenameName(e.target.value)}
                              />
                            </div>
                            <DialogFooter>
                              <DialogClose asChild>
                                <Button variant="outline">Cancel</Button>
                              </DialogClose>
                              <Button
                                onClick={() => renameMutation.mutate({ id: tenant.id, name: renameName })}
                                disabled={renameMutation.isPending || !renameName}
                              >
                                {renameMutation.isPending ? 'Saving...' : 'Save'}
                              </Button>
                            </DialogFooter>
                          </DialogContent>
                        </Dialog>

                        {/* Delete */}
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-destructive">
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Delete {tenant.name}?</AlertDialogTitle>
                              <AlertDialogDescription>
                                This will permanently delete the tenant and all associated data. This action cannot be undone.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction
                                onClick={() => deleteMutation.mutate(tenant.id)}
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
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export const Route = createFileRoute('/_platform/tenants/')({
  component: TenantsPage,
});
