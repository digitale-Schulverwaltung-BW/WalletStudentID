import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, useEffect } from 'react';
import { ChevronUp, ChevronDown, Search, CreditCard, Send, Ban, ChevronLeft, ChevronRight, Check, X, Trash2 } from 'lucide-react';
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

interface BulkPurgeResponse {
  purged: number;
  skipped: number;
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
    case 'success': return 'bg-emerald-500';
    case 'failed':  return 'bg-rose-500';
    case 'pending': return 'bg-slate-300';
  }
}

function platformLabel(status: 'success' | 'failed' | 'pending'): string {
  switch (status) {
    case 'success': return 'Installed';
    case 'failed':  return 'Failed';
    case 'pending': return 'Pending';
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
  if (!iso) return '\u2014';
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
  const [bulkPurgeOpen, setBulkPurgeOpen] = useState(false);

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

  const bulkPurgeMutation = useMutation({
    mutationFn: (ids: string[]) =>
      apiFetch<BulkPurgeResponse>('/admin/api/passes/bulk-purge', {
        method: 'POST',
        body: JSON.stringify({ ids }),
      }),
    onSuccess: (data) => {
      setBulkPurgeOpen(false);
      setSelectedIds(new Set());
      const msg = data.skipped > 0
        ? `Purged ${data.purged} passes, ${data.skipped} skipped`
        : `Purged ${data.purged} passes`;
      toast.success(msg);
      void queryClient.invalidateQueries({ queryKey: ['tenant', 'passes'] });
    },
    onError: (err: Error) => {
      setBulkPurgeOpen(false);
      toast.error(`Bulk purge failed: ${err.message}`);
    },
  });

  const isBulkPending = bulkVoidMutation.isPending || bulkPushMutation.isPending || bulkPurgeMutation.isPending;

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

  const allSelectedPurgeable = selectedIds.size > 0 && [...selectedIds].every((id) => {
    const p = passes.find((row) => row.id === id);
    return p && (p.status === 'expired' || p.status === 'voided');
  });

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div>
      {/* Page header */}
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight">Passes</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {total > 0 ? `${total} total passes` : 'Manage student wallet passes'}
        </p>
      </div>

      {/* Status tabs */}
      <div className="flex gap-1 mb-4 border-b border-border/60">
        {STATUS_TABS.map((tab) => {
          const isActive = status === tab.value;
          return (
            <button
              key={tab.value}
              onClick={() => handleTabClick(tab.value)}
              className={[
                'px-4 py-2 text-sm font-medium transition-all -mb-px',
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

      {/* Search + filter bar */}
      <div className="flex gap-3 mb-4">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground/50" />
          <input
            className="flex h-9 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-sm shadow-sm transition-all placeholder:text-muted-foreground/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:border-primary/50"
            placeholder="Search by name or shortcode..."
            value={localQ}
            onChange={(e) => setLocalQ(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            onBlur={handleSearchBlur}
          />
        </div>
        <select
          value={themeId}
          onChange={(e) => handleThemeChange(e.target.value)}
          className="h-9 rounded-lg border border-border bg-card px-3 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        >
          <option value="">All themes</option>
          {themeOptions.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <div className="border-b border-border/60 bg-muted/40 px-5 py-3">
            <div className="skeleton h-3 w-full max-w-md" />
          </div>
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex items-center gap-4 border-b border-border/60 px-5 py-4 last:border-0">
              <div className="skeleton h-4 w-4" />
              <div className="skeleton h-4 w-40" />
              <div className="skeleton h-4 w-24" />
              <div className="skeleton h-5 w-20" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">Failed to load passes.</div>
      ) : passes.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-card py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-muted mb-4">
            <CreditCard className="h-6 w-6 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium text-foreground">
            {hasSearch ? 'No passes match your search' : 'No passes found'}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {hasSearch ? 'Try adjusting your filters.' : 'Passes will appear here once created via API.'}
          </p>
        </div>
      ) : (
        <>
          <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/60 bg-muted/40">
                  <th className="px-5 py-3 w-10">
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
                          'px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground',
                          canSort ? 'cursor-pointer select-none hover:text-foreground transition-colors' : '',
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
                        'border-b border-border/40 last:border-0 cursor-pointer hover:bg-muted/30 transition-colors',
                        selectedIds.has(pass.id) ? 'bg-primary/5' : '',
                      ].join(' ')}
                    >
                      <td className="px-5 py-3.5" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={selectedIds.has(pass.id)}
                          onCheckedChange={() => toggleOne(pass.id)}
                        />
                      </td>
                      <td className="px-5 py-3.5 font-medium">{name}</td>
                      <td className="px-5 py-3.5 text-muted-foreground">
                        {pass.themeName ?? '\u2014'}
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-muted-foreground">
                        {pass.studentData.student_shortcode}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge label={badge.label} variant={badge.variant} />
                      </td>
                      <td className="px-5 py-3.5 text-muted-foreground tabular-nums">
                        {formatDate(pass.createdAt)}
                      </td>
                      <td className="px-5 py-3.5 text-muted-foreground tabular-nums">
                        {formatDate(validUntil)}
                      </td>
                      <td className="px-5 py-3.5">
                        <span className="inline-flex items-center gap-3">
                          <span className="inline-flex items-center gap-1" title={`Apple: ${platformLabel(pass.appleStatus)}${pass.appleDownloadedAt ? ' — Installed' : ''}`}>
                            <span className={`inline-flex items-center justify-center w-4 h-4 rounded text-[9px] font-bold leading-none text-white ${platformDotClass(pass.appleStatus)}`}>A</span>
                            {pass.appleDownloadedAt
                              ? <Check className="w-3 h-3 text-emerald-500" />
                              : <X className="w-3 h-3 text-muted-foreground/40" />}
                          </span>
                          <span className="inline-flex items-center gap-1" title={`Google: ${platformLabel(pass.googleStatus)}${pass.googleInstalledAt ? ' — Installed' : ''}`}>
                            <span className={`inline-flex items-center justify-center w-4 h-4 rounded text-[9px] font-bold leading-none text-white ${platformDotClass(pass.googleStatus)}`}>G</span>
                            {pass.googleInstalledAt
                              ? <Check className="w-3 h-3 text-emerald-500" />
                              : <X className="w-3 h-3 text-muted-foreground/40" />}
                          </span>
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between mt-4 text-sm">
            <span className="text-muted-foreground">
              Page <span className="font-medium text-foreground">{page}</span> of <span className="font-medium text-foreground">{totalPages}</span>
            </span>
            <div className="flex gap-1">
              <Button
                variant="outline"
                size="sm"
                onClick={handlePrev}
                disabled={page <= 1}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleNext}
                disabled={page * LIMIT >= total}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {/* Floating bulk action bar */}
          {selectedIds.size > 0 && (
            <div className="sticky bottom-4 mx-4 mt-4 flex items-center justify-between rounded-xl bg-sidebar px-5 py-3.5 text-sm text-white shadow-xl shadow-black/20">
              <span><strong>{selectedIds.size}</strong> passes selected</span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  className="bg-primary hover:bg-primary/90 text-white shadow-none"
                  disabled={isBulkPending}
                  onClick={() => setBulkPushOpen(true)}
                >
                  <Send className="h-3.5 w-3.5" />
                  Push to Devices
                </Button>
                <Button
                  size="sm"
                  className="bg-rose-600 hover:bg-rose-700 text-white shadow-none"
                  disabled={isBulkPending}
                  onClick={() => setBulkVoidOpen(true)}
                >
                  <Ban className="h-3.5 w-3.5" />
                  Void Selected
                </Button>
                {allSelectedPurgeable && (
                  <Button
                    size="sm"
                    className="bg-rose-800 hover:bg-rose-900 text-white shadow-none"
                    disabled={isBulkPending}
                    onClick={() => setBulkPurgeOpen(true)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Purge Selected
                  </Button>
                )}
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

          {/* Bulk purge confirmation */}
          <Dialog open={bulkPurgeOpen} onOpenChange={setBulkPurgeOpen}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Purge Selected Passes</DialogTitle>
                <DialogDescription>
                  Permanently remove {selectedIds.size} pass records? This cannot be undone.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button variant="outline" onClick={() => setBulkPurgeOpen(false)} disabled={bulkPurgeMutation.isPending}>
                  Cancel
                </Button>
                <Button variant="destructive" onClick={() => bulkPurgeMutation.mutate([...selectedIds])} disabled={bulkPurgeMutation.isPending}>
                  {bulkPurgeMutation.isPending ? 'Purging...' : 'Purge'}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
    </div>
  );
}
