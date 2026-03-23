import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, useEffect } from 'react';
import { ChevronUp, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api-client';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';

// ── Types ─────────────────────────────────────────────────────────────────────

interface PassRow {
  id: string;
  studentData: {
    first_name: string;
    last_name: string;
    student_shortcode: string;
    valid_until?: string;
    [key: string]: unknown;
  };
  status: 'active' | 'voided' | 'expired';
  appleStatus: 'success' | 'failed' | 'pending';
  googleStatus: 'success' | 'failed' | 'pending';
  createdAt: string;
  voidedAt: string | null;
  appleDownloadedAt: string | null;
  googleInstalledAt: string | null;
  themeName: string | null;
}

interface PassListResponse {
  passes: PassRow[];
  total: number;
  page: number;
  limit: number;
}

interface ThemeOption {
  id: string;
  name: string;
}

interface BulkActionResponse {
  succeeded: number;
  failed: number;
}

type SortDir = 'asc' | 'desc';

interface PassesSearch {
  page:    number;
  sort:    string;
  dir:     SortDir;
  status:  string;
  q:       string;
  themeId: string;
}

// ── Route ─────────────────────────────────────────────────────────────────────

export const Route = createFileRoute('/_tenant/passes/')({
  validateSearch: (search: Record<string, unknown>) => ({
    page:    typeof search.page   === 'number' ? search.page   : 1,
    sort:    typeof search.sort   === 'string' ? search.sort   : 'created_at',
    dir:     search.dir === 'asc' ? 'asc' as const : 'desc' as const,
    status:  typeof search.status === 'string' ? search.status : 'active',
    q:       typeof search.q      === 'string' ? search.q      : '',
    themeId: typeof search.themeId === 'string' ? search.themeId : '',
  }),
  component: PassesPage,
});

// ── Helpers ───────────────────────────────────────────────────────────────────

const LIMIT = 25;

const STATUS_TABS: { label: string; value: string }[] = [
  { label: 'All',     value: '' },
  { label: 'Active',  value: 'active' },
  { label: 'Voided',  value: 'voided' },
  { label: 'Expired', value: 'expired' },
];

const SORTABLE_COLUMNS: { key: string; label: string }[] = [
  { key: 'name',       label: 'Name'       },
  { key: 'theme',      label: 'Theme'      },
  { key: 'shortcode',  label: 'Shortcode'  },
  { key: 'status',     label: 'Status'     },
  { key: 'created_at', label: 'Created'    },
  { key: 'valid_until',label: 'Valid Until' },
  { key: 'platforms',  label: 'Platforms'  },
];

const SORTABLE_KEYS = new Set(['name', 'status', 'created_at', 'valid_until']);

function platformDotClass(status: 'success' | 'failed' | 'pending'): string {
  switch (status) {
    case 'success': return 'bg-green-500';
    case 'failed':  return 'bg-red-500';
    case 'pending': return 'bg-gray-300';
  }
}

function statusBadgeProps(status: PassRow['status']): { label: string; variant: 'green' | 'yellow' | 'red' | 'neutral' } {
  switch (status) {
    case 'active':  return { label: 'Active',  variant: 'green'   };
    case 'voided':  return { label: 'Voided',  variant: 'red'     };
    case 'expired': return { label: 'Expired', variant: 'neutral' };
  }
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString();
}

// ── Component ─────────────────────────────────────────────────────────────────

function PassesPage() {
  const { page, sort, dir, status, q, themeId } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });

  // Local search input state (debounced via blur / Enter)
  const [localQ, setLocalQ] = useState(q);

  // ── Multi-select state ─────────────────────────────────────────────────
  const queryClient = useQueryClient();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkPushOpen, setBulkPushOpen] = useState(false);
  const [bulkVoidOpen, setBulkVoidOpen] = useState(false);

  // Clear selection on any filter/page change
  useEffect(() => {
    setSelectedIds(new Set());
  }, [page, sort, dir, status, q, themeId]);

  function toggleOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (selectedIds.size === passes.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(passes.map((p) => p.id)));
    }
  }

  const bulkVoidMutation = useMutation({
    mutationFn: (ids: string[]) =>
      apiFetch<BulkActionResponse>('/admin/api/passes/bulk-void', {
        method: 'POST',
        body: JSON.stringify({ ids }),
      }),
    onSuccess: (data) => {
      setBulkVoidOpen(false);
      setSelectedIds(new Set());
      const msg = data.failed > 0
        ? `Voided ${data.succeeded} passes, ${data.failed} failed`
        : `Voided ${data.succeeded} passes`;
      toast.success(msg);
      void queryClient.invalidateQueries({ queryKey: ['tenant', 'passes'] });
    },
    onError: (err: Error) => {
      setBulkVoidOpen(false);
      toast.error(`Bulk void failed: ${err.message}`);
    },
  });

  const bulkPushMutation = useMutation({
    mutationFn: (ids: string[]) =>
      apiFetch<BulkActionResponse>('/admin/api/passes/bulk-push', {
        method: 'POST',
        body: JSON.stringify({ ids }),
      }),
    onSuccess: (data) => {
      setBulkPushOpen(false);
      setSelectedIds(new Set());
      const msg = data.failed > 0
        ? `Pushed ${data.succeeded} passes, ${data.failed} failed`
        : `Pushed ${data.succeeded} passes`;
      toast.success(msg);
      void queryClient.invalidateQueries({ queryKey: ['tenant', 'passes'] });
    },
    onError: (err: Error) => {
      setBulkPushOpen(false);
      toast.error(`Bulk push failed: ${err.message}`);
    },
  });

  const isBulkPending = bulkVoidMutation.isPending || bulkPushMutation.isPending;

  const { data, isLoading, error } = useQuery({
    queryKey: ['tenant', 'passes', { page, sort, dir, status, q, themeId }],
    queryFn: () => {
      const params = new URLSearchParams();
      if (q)       params.set('q',       q);
      if (status)  params.set('status',  status);
      if (themeId) params.set('themeId', themeId);
      params.set('sort',  sort);
      params.set('dir',   dir);
      params.set('page',  String(page));
      params.set('limit', String(LIMIT));
      return apiFetch<PassListResponse>(`/admin/api/passes?${params.toString()}`);
    },
  });

  const { data: themesData } = useQuery({
    queryKey: ['tenant', 'themes'],
    queryFn: () => apiFetch<{ themes: ThemeOption[] }>('/admin/api/themes'),
  });
  const themeOptions = themesData?.themes ?? [];

  // ── Handlers ──────────────────────────────────────────────────────────────

  function handleTabClick(value: string) {
    void navigate({ search: (prev: PassesSearch) => ({ ...prev, status: value, page: 1 }) });
  }

  function commitSearch(value: string) {
    void navigate({ search: (prev: PassesSearch) => ({ ...prev, q: value, page: 1 }) });
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      commitSearch(localQ);
    }
  }

  function handleSearchBlur() {
    if (localQ !== q) {
      commitSearch(localQ);
    }
  }

  function handleSort(col: string) {
    if (!SORTABLE_KEYS.has(col)) return;
    if (col === sort) {
      void navigate({ search: (prev: PassesSearch) => ({ ...prev, dir: dir === 'asc' ? ('desc' as const) : ('asc' as const), page: 1 }) });
    } else {
      void navigate({ search: (prev: PassesSearch) => ({ ...prev, sort: col, dir: 'desc' as const, page: 1 }) });
    }
  }

  function handleRowClick(passId: string) {
    void navigate({ to: '/passes/$passId', params: { passId } });
  }

  function handlePrev() {
    void navigate({ search: (prev: PassesSearch) => ({ ...prev, page: prev.page - 1 }) });
  }

  function handleNext() {
    void navigate({ search: (prev: PassesSearch) => ({ ...prev, page: prev.page + 1 }) });
  }

  function handleThemeChange(value: string) {
    void navigate({ search: (prev: PassesSearch) => ({ ...prev, themeId: value, page: 1 }) });
  }

  // ── Derived state ─────────────────────────────────────────────────────────

  const passes = data?.passes ?? [];
  const total  = data?.total  ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / LIMIT));
  const hasSearch  = q.trim() !== '' || status !== '' || themeId !== '';

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div>
      {/* Page header */}
      <div className="mb-6">
        <h1 className="text-xl font-semibold">Passes</h1>
      </div>

      {/* Status tabs */}
      <div className="flex gap-1 mb-4 border-b">
        {STATUS_TABS.map((tab) => {
          const isActive = status === tab.value;
          return (
            <button
              key={tab.value}
              onClick={() => handleTabClick(tab.value)}
              className={[
                'px-4 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'border-b-2 border-primary text-primary'
                  : 'text-muted-foreground hover:text-foreground',
              ].join(' ')}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Search box + theme filter */}
      <div className="flex gap-3 mb-4">
        <Input
          className="max-w-sm"
          placeholder="Search by name or shortcode..."
          value={localQ}
          onChange={(e) => setLocalQ(e.target.value)}
          onKeyDown={handleSearchKeyDown}
          onBlur={handleSearchBlur}
        />
        <select
          value={themeId}
          onChange={(e) => handleThemeChange(e.target.value)}
          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
        >
          <option value="">All themes</option>
          {themeOptions.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="text-sm text-muted-foreground">Loading passes...</div>
      ) : error ? (
        <div className="text-sm text-red-600">Failed to load passes.</div>
      ) : passes.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {hasSearch ? 'No passes match your search.' : 'No passes found.'}
        </p>
      ) : (
        <>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="pb-2 pl-3 pr-2 w-10">
                  <Checkbox
                    checked={
                      passes.length > 0 && selectedIds.size === passes.length
                        ? true
                        : selectedIds.size > 0
                          ? 'indeterminate'
                          : false
                    }
                    onCheckedChange={toggleAll}
                  />
                </th>
                {SORTABLE_COLUMNS.map((col) => {
                  const isSorted = sort === col.key;
                  const canSort  = SORTABLE_KEYS.has(col.key);
                  return (
                    <th
                      key={col.key}
                      className={[
                        'pb-2 pr-4 font-medium',
                        canSort ? 'cursor-pointer select-none hover:text-foreground' : '',
                      ].join(' ')}
                      onClick={() => canSort && handleSort(col.key)}
                    >
                      <span className="inline-flex items-center gap-1">
                        {col.label}
                        {isSorted && (
                          dir === 'asc'
                            ? <ChevronUp className="w-3 h-3" />
                            : <ChevronDown className="w-3 h-3" />
                        )}
                      </span>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {passes.map((pass) => {
                const badge = statusBadgeProps(pass.status);
                const name  = `${pass.studentData.first_name} ${pass.studentData.last_name}`.trim();
                const validUntil = typeof pass.studentData.valid_until === 'string'
                  ? pass.studentData.valid_until
                  : null;
                return (
                  <tr
                    key={pass.id}
                    onClick={() => handleRowClick(pass.id)}
                    className={[
                      'border-b last:border-0 cursor-pointer hover:bg-muted/50 transition-colors',
                      selectedIds.has(pass.id) ? 'bg-blue-50' : '',
                    ].join(' ')}
                  >
                    <td className="py-3 pl-3 pr-2" onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={selectedIds.has(pass.id)}
                        onCheckedChange={() => toggleOne(pass.id)}
                      />
                    </td>
                    <td className="py-3 pr-4 font-medium">{name}</td>
                    <td className="py-3 pr-4 text-muted-foreground">
                      {pass.themeName ?? '—'}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-muted-foreground">
                      {pass.studentData.student_shortcode}
                    </td>
                    <td className="py-3 pr-4">
                      <Badge label={badge.label} variant={badge.variant} />
                    </td>
                    <td className="py-3 pr-4 text-muted-foreground">
                      {formatDate(pass.createdAt)}
                    </td>
                    <td className="py-3 text-muted-foreground">
                      {formatDate(validUntil)}
                    </td>
                    <td className="py-3">
                      <span className="inline-flex items-center gap-1.5">
                        <span title={`Apple: ${pass.appleStatus}`} className={`inline-block w-2 h-2 rounded-full ${platformDotClass(pass.appleStatus)}`} />
                        <span title={`Google: ${pass.googleStatus}`} className={`inline-block w-2 h-2 rounded-full ${platformDotClass(pass.googleStatus)}`} />
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Pagination */}
          <div className="flex items-center justify-between mt-4 text-sm text-muted-foreground">
            <span>Page {page} of {totalPages}</span>
            <div className="flex gap-2">
              <button
                onClick={handlePrev}
                disabled={page <= 1}
                className="px-3 py-1 rounded border disabled:opacity-50 hover:bg-muted transition-colors"
              >
                Previous
              </button>
              <button
                onClick={handleNext}
                disabled={page * LIMIT >= total}
                className="px-3 py-1 rounded border disabled:opacity-50 hover:bg-muted transition-colors"
              >
                Next
              </button>
            </div>
          </div>

          {/* Floating bulk action bar */}
          {selectedIds.size > 0 && (
            <div className="sticky bottom-4 mx-4 mt-4 flex items-center justify-between rounded-lg bg-slate-800 px-4 py-3 text-sm text-white shadow-lg">
              <span><strong>{selectedIds.size}</strong> passes selected</span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  className="bg-blue-500 hover:bg-blue-600 text-white"
                  disabled={isBulkPending}
                  onClick={() => setBulkPushOpen(true)}
                >
                  Push to Devices
                </Button>
                <Button
                  size="sm"
                  className="bg-red-500 hover:bg-red-600 text-white"
                  disabled={isBulkPending}
                  onClick={() => setBulkVoidOpen(true)}
                >
                  Void Selected
                </Button>
              </div>
            </div>
          )}

          {/* Bulk push confirmation */}
          <Dialog open={bulkPushOpen} onOpenChange={setBulkPushOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Push to Devices</DialogTitle>
                <DialogDescription>
                  Push {selectedIds.size} passes to devices? This will trigger a refresh on all installed passes.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setBulkPushOpen(false)} disabled={bulkPushMutation.isPending}>
                  Cancel
                </Button>
                <Button onClick={() => bulkPushMutation.mutate([...selectedIds])} disabled={bulkPushMutation.isPending}>
                  {bulkPushMutation.isPending ? 'Pushing...' : 'Confirm'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

          {/* Bulk void confirmation */}
          <Dialog open={bulkVoidOpen} onOpenChange={setBulkVoidOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Void Selected Passes</DialogTitle>
                <DialogDescription>
                  Void {selectedIds.size} passes? This action cannot be undone.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setBulkVoidOpen(false)} disabled={bulkVoidMutation.isPending}>
                  Cancel
                </Button>
                <Button variant="destructive" onClick={() => bulkVoidMutation.mutate([...selectedIds])} disabled={bulkVoidMutation.isPending}>
                  {bulkVoidMutation.isPending ? 'Voiding...' : 'Void'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
}
