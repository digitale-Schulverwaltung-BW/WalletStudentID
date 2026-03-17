import { createFileRoute, useNavigate, Link, useBlocker } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { apiFetch } from '@/lib/api-client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { PassPreviewWidget } from '@/components/pass-preview/PassPreviewWidget';
import type { ThemeConfig, StudentFieldName } from '@/lib/preview/types';

// ── Types ─────────────────────────────────────────────────────────────────────

interface PassDetail {
  id: string;
  externalId: string;
  studentData: Record<string, unknown>;
  appleStatus: 'success' | 'failed' | 'pending';
  googleStatus: 'success' | 'failed' | 'pending';
  appleError: { code: string; message: string } | null;
  googleError: { code: string; message: string } | null;
  status: 'active' | 'voided' | 'expired';
  createdAt: string;
  updatedAt: string;
  voidedAt: string | null;
  appleDownloadedAt: string | null;
  googleInstalledAt: string | null;
  themeId: string;
}

interface ReissueLinksResponse {
  appleUrl: string | null;
  googleUrl: string | null;
}

// ── Route ─────────────────────────────────────────────────────────────────────

export const Route = createFileRoute('/_tenant/passes/$passId')({
  component: PassDetailPage,
});

// ── Helpers ───────────────────────────────────────────────────────────────────

type PlatformStatus = 'success' | 'failed' | 'pending';

function platformBadgeProps(status: PlatformStatus): { label: string; variant: 'green' | 'red' | 'neutral' } {
  switch (status) {
    case 'success': return { label: 'Success', variant: 'green'   };
    case 'failed':  return { label: 'Failed',  variant: 'red'     };
    case 'pending': return { label: 'Pending', variant: 'neutral' };
  }
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString();
}

// Only authToken is hidden — image URL fields are now editable
const HIDDEN_STUDENT_KEYS = new Set(['authToken']);

function toLabel(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

// ── Component ─────────────────────────────────────────────────────────────────

function PassDetailPage() {
  const { passId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // ── Form state ────────────────────────────────────────────────────────────

  const [formValues, setFormValues]       = useState<Record<string, string>>({});
  const [initialValues, setInitialValues] = useState<Record<string, string>>({});
  const [confirmOpen, setConfirmOpen]     = useState(false);

  // Dialog state for delete / reissue
  const [deleteOpen, setDeleteOpen]   = useState(false);
  const [reissueOpen, setReissueOpen] = useState(false);
  const [reissueLinks, setReissueLinks] = useState<ReissueLinksResponse | null>(null);

  // ── Data fetching ──────────────────────────────────────────────────────────

  const { data: pass, isLoading, error } = useQuery({
    queryKey: ['tenant', 'passes', passId],
    queryFn: () => apiFetch<{ pass: PassDetail }>(`/admin/api/passes/${passId}`).then(r => r.pass),
  });

  // Sequential theme query — only fires after pass data arrives
  const { data: themeData } = useQuery({
    queryKey: ['tenant', 'theme', pass?.themeId],
    queryFn: () => apiFetch<{ theme: { config: ThemeConfig } }>(`/admin/api/themes/${pass!.themeId}`),
    enabled: !!pass?.themeId,
  });

  // Seed form once when pass data arrives (empty-check guard prevents re-seed)
  useEffect(() => {
    if (pass && Object.keys(formValues).length === 0) {
      const editable = Object.fromEntries(
        Object.entries(pass.studentData)
          .filter(([key]) => !HIDDEN_STUDENT_KEYS.has(key))
          .map(([key, val]) => [key, String(val ?? '')])
      );
      setFormValues(editable);
      setInitialValues(editable);
    }
  }, [pass]);  // eslint-disable-line react-hooks/exhaustive-deps

  // Compute isDirty inline — no useEffect
  const isDirty = Object.keys(formValues).some(k => formValues[k] !== initialValues[k]);

  // ── Handlers ──────────────────────────────────────────────────────────────

  function handleFieldChange(key: string, value: string) {
    setFormValues(prev => ({ ...prev, [key]: value }));
  }

  function handleDiscard() {
    setFormValues({ ...initialValues });
  }

  // ── Mutations ─────────────────────────────────────────────────────────────

  const saveMutation = useMutation({
    mutationFn: (student: Record<string, string>) =>
      apiFetch(`/admin/api/passes/${passId}`, {
        method: 'PATCH',
        body: JSON.stringify({ student }),
      }),
    onSuccess: () => {
      setInitialValues({ ...formValues });
      setConfirmOpen(false);
      toast.success('Pass updated. Device refresh may take ~30 seconds.');
      void queryClient.invalidateQueries({ queryKey: ['tenant', 'passes', passId] });
    },
    onError: (err: Error) => toast.error(`Update failed: ${err.message}`),
  });

  const deleteMutation = useMutation({
    mutationFn: () => apiFetch(`/admin/api/passes/${passId}`, { method: 'DELETE' }),
    onSuccess: () => void navigate({ to: '/passes' }),
  });

  const reissueMutation = useMutation({
    mutationFn: () => apiFetch<ReissueLinksResponse>(`/admin/api/passes/${passId}/reissue-links`, { method: 'POST' }),
    onSuccess: (data) => {
      setReissueLinks(data);
      setReissueOpen(true);
    },
  });

  // ── Navigation guard ──────────────────────────────────────────────────────

  const { status: blockerStatus, proceed, reset: resetBlocker } = useBlocker({
    shouldBlockFn: () => isDirty,
    withResolver: true,
    enableBeforeUnload: true,
  });

  // ── Render ────────────────────────────────────────────────────────────────

  if (isLoading) {
    return <div className="text-sm text-muted-foreground">Loading pass...</div>;
  }

  if (error || !pass) {
    return <div className="text-sm text-red-600">Failed to load pass.</div>;
  }

  const appleBadge  = platformBadgeProps(pass.appleStatus);
  const googleBadge = platformBadgeProps(pass.googleStatus);

  return (
    <div className="flex flex-col h-full">

      {/* Sticky header */}
      <div className="sticky top-0 z-10 bg-background border-b px-6 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/passes"
            className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground shrink-0"
          >
            &larr; Passes
          </Link>
          <span className="text-muted-foreground">/</span>
          <span className="text-sm font-medium truncate font-mono">{pass.externalId}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={handleDiscard}
            disabled={!isDirty}
          >
            Discard
          </Button>
          <Button
            size="sm"
            onClick={() => setConfirmOpen(true)}
            disabled={saveMutation.isPending}
            className="relative"
          >
            {isDirty && (
              <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-orange-400" />
            )}
            Save + Push
          </Button>
        </div>
      </div>

      {/* 60/40 split */}
      <div className="flex flex-1 overflow-hidden lg:flex-row flex-col">

        {/* Form pane — 60% */}
        <div className="lg:w-3/5 w-full overflow-auto p-6">

          {/* Page heading */}
          <div className="mb-6">
            <h1 className="text-xl font-semibold">Pass Detail</h1>
            <p className="text-xs text-muted-foreground mt-0.5 font-mono">ID: {pass.id}</p>
          </div>

          {/* Section 1 — Student Information (editable) */}
          <section className="mb-8">
            <h2 className="text-base font-semibold mb-4">Student Information</h2>
            <div className="grid gap-4">
              {Object.entries(formValues).map(([key, value]) => (
                <div key={key} className="grid gap-1.5">
                  <Label htmlFor={`field-${key}`}>{toLabel(key)}</Label>
                  <Input
                    id={`field-${key}`}
                    value={value}
                    onChange={e => handleFieldChange(key, e.target.value)}
                    className={formValues[key] !== initialValues[key] ? 'ring-2 ring-amber-400 ring-offset-1' : ''}
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Section 2 — Platform Status (read-only) */}
          <section className="mb-8">
            <h2 className="text-base font-semibold mb-3">Platform Status</h2>
            <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
              <div className="font-medium text-muted-foreground">Apple Wallet</div>
              <div>
                <Badge label={appleBadge.label} variant={appleBadge.variant} />
                {pass.appleStatus === 'failed' && pass.appleError && (
                  <p className="mt-1 text-xs text-red-600">{pass.appleError.message}</p>
                )}
              </div>
              <div className="font-medium text-muted-foreground">Google Wallet</div>
              <div>
                <Badge label={googleBadge.label} variant={googleBadge.variant} />
                {pass.googleStatus === 'failed' && pass.googleError && (
                  <p className="mt-1 text-xs text-red-600">{pass.googleError.message}</p>
                )}
              </div>
            </div>
          </section>

          {/* Section 3 — Timestamps (read-only) */}
          <section className="mb-8">
            <h2 className="text-base font-semibold mb-3">Timestamps</h2>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
              <dt className="text-muted-foreground font-medium">Created</dt>
              <dd>{formatDate(pass.createdAt)}</dd>
              <dt className="text-muted-foreground font-medium">Updated</dt>
              <dd>{formatDate(pass.updatedAt)}</dd>
              <dt className="text-muted-foreground font-medium">Voided</dt>
              <dd>{formatDate(pass.voidedAt)}</dd>
              <dt className="text-muted-foreground font-medium">Apple Downloaded</dt>
              <dd>{formatDate(pass.appleDownloadedAt)}</dd>
              <dt className="text-muted-foreground font-medium">Google Installed</dt>
              <dd>{formatDate(pass.googleInstalledAt)}</dd>
            </dl>
          </section>

          {/* Section 4 — Actions */}
          <section className="flex gap-3">
            <Button
              variant="default"
              disabled={reissueMutation.isPending}
              onClick={() => reissueMutation.mutate()}
            >
              {reissueMutation.isPending ? 'Loading...' : 'Reissue Links'}
            </Button>
            <Button
              variant="destructive"
              onClick={() => setDeleteOpen(true)}
            >
              Delete
            </Button>
          </section>
        </div>

        {/* Preview pane — 40% */}
        <div className="lg:w-2/5 w-full overflow-auto p-6 border-l lg:border-l border-t lg:border-t-0">
          <div className="sticky top-4">
            <h2 className="text-base font-semibold mb-4">Pass Preview</h2>
            {themeData ? (
              <PassPreviewWidget
                config={themeData.theme.config}
                studentData={formValues as Partial<Record<StudentFieldName, string>>}
              />
            ) : pass?.themeId ? (
              <p className="text-sm text-muted-foreground">Loading preview...</p>
            ) : (
              <p className="text-sm text-muted-foreground">Preview unavailable</p>
            )}
          </div>
        </div>
      </div>

      {/* Save + Push confirmation dialog */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send Update to Device</DialogTitle>
            <DialogDescription>
              Update will be sent to the student's installed pass. Device refresh may take ~30 seconds.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={saveMutation.isPending}>
              Cancel
            </Button>
            <Button onClick={() => saveMutation.mutate(formValues)} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Confirm'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Navigation guard dialog */}
      {blockerStatus === 'blocked' && (
        <Dialog open>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Unsaved Changes</DialogTitle>
              <DialogDescription>You have unsaved changes. Leave without saving?</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={resetBlocker}>Stay</Button>
              <Button variant="destructive" onClick={proceed}>Leave</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Delete confirmation dialog */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Pass</DialogTitle>
            <DialogDescription>
              Are you sure you want to delete this pass? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setDeleteOpen(false)}
              disabled={deleteMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() => deleteMutation.mutate()}
            >
              {deleteMutation.isPending ? 'Deleting...' : 'Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reissue Links modal */}
      <Dialog open={reissueOpen} onOpenChange={setReissueOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reissue Links</DialogTitle>
            <DialogDescription>Copy the download links for Apple Wallet and Google Wallet.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-2">
            <div>
              <p className="text-sm font-medium mb-1">Apple Wallet</p>
              <div className="flex gap-2 items-center">
                <input
                  readOnly
                  value={reissueLinks?.appleUrl ?? '—'}
                  className="flex-1 rounded-md border bg-muted px-3 py-1.5 text-sm font-mono"
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!reissueLinks?.appleUrl}
                  onClick={() => {
                    if (reissueLinks?.appleUrl) {
                      void navigator.clipboard.writeText(reissueLinks.appleUrl);
                    }
                  }}
                >
                  Copy
                </Button>
              </div>
            </div>
            <div>
              <p className="text-sm font-medium mb-1">Google Wallet</p>
              <div className="flex gap-2 items-center">
                <input
                  readOnly
                  value={reissueLinks?.googleUrl ?? '—'}
                  className="flex-1 rounded-md border bg-muted px-3 py-1.5 text-sm font-mono"
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!reissueLinks?.googleUrl}
                  onClick={() => {
                    if (reissueLinks?.googleUrl) {
                      void navigator.clipboard.writeText(reissueLinks.googleUrl);
                    }
                  }}
                >
                  Copy
                </Button>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReissueOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
