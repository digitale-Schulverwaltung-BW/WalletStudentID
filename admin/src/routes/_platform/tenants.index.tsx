import { useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { Badge } from '@/components/ui/badge';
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
  if (days > 60) return { label: `Apple • ${days}d`, variant: 'green' };
  if (days > 30) return { label: `Apple • ${days}d`, variant: 'yellow' };
  return { label: `Apple • ${days}d`, variant: 'red' };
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

  if (isPending) return <div className="text-sm text-muted-foreground">Loading...</div>;
  if (error) return <div className="text-sm text-red-600">{error.message}</div>;

  const tenants = data?.tenants ?? [];

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold">Tenants</h1>
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogTrigger asChild>
            <button className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90">
              Create Tenant
            </button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Tenant</DialogTitle>
            </DialogHeader>
            <div className="grid gap-3 py-2">
              <input
                placeholder="Name"
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                className="rounded-md border px-3 py-2 text-sm"
              />
              <input
                placeholder="Slug (e.g. acme-university)"
                value={createSlug}
                onChange={(e) => setCreateSlug(e.target.value)}
                className="rounded-md border px-3 py-2 text-sm"
              />
            </div>
            <DialogFooter>
              <DialogClose asChild>
                <button className="rounded-md border px-4 py-2 text-sm">Cancel</button>
              </DialogClose>
              <button
                onClick={() => createMutation.mutate({ name: createName, slug: createSlug })}
                disabled={createMutation.isPending || !createName || !createSlug}
                className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
              >
                {createMutation.isPending ? 'Creating...' : 'Create'}
              </button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {tenants.length === 0 ? (
        <p className="text-sm text-muted-foreground">No tenants yet. Create one to get started.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="pb-2 pr-4 font-medium">Name</th>
              <th className="pb-2 pr-4 font-medium">Active Passes</th>
              <th className="pb-2 pr-4 font-medium">Cert Health</th>
              <th className="pb-2 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {tenants.map((tenant) => {
              const badge = certBadgeProps(tenant.appleCertDaysRemaining);
              return (
                <tr key={tenant.id} className="border-b last:border-0">
                  <td className="py-3 pr-4">
                    <Link
                      to="/tenants/$tenantId"
                      params={{ tenantId: tenant.id }}
                      className="font-medium hover:underline"
                    >
                      {tenant.name}
                    </Link>
                  </td>
                  <td className="py-3 pr-4 text-muted-foreground">{tenant.activePassCount}</td>
                  <td className="py-3 pr-4">
                    <Badge label={badge.label} variant={badge.variant} />
                  </td>
                  <td className="py-3">
                    <div className="flex gap-2">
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
                          <button className="text-xs text-muted-foreground hover:text-foreground">
                            Rename
                          </button>
                        </DialogTrigger>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Rename Tenant</DialogTitle>
                          </DialogHeader>
                          <input
                            value={renameName}
                            onChange={(e) => setRenameName(e.target.value)}
                            className="rounded-md border px-3 py-2 text-sm"
                          />
                          <DialogFooter>
                            <DialogClose asChild>
                              <button className="rounded-md border px-4 py-2 text-sm">Cancel</button>
                            </DialogClose>
                            <button
                              onClick={() => renameMutation.mutate({ id: tenant.id, name: renameName })}
                              disabled={renameMutation.isPending || !renameName}
                              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                            >
                              {renameMutation.isPending ? 'Saving...' : 'Save'}
                            </button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>

                      {/* Delete */}
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <button className="text-xs text-red-600 hover:text-red-700">Delete</button>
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
      )}
    </div>
  );
}

export const Route = createFileRoute('/_platform/tenants/')({
  component: TenantsPage,
});
