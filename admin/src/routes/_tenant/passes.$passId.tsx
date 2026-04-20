import { createFileRoute, useNavigate, Link, useBlocker } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, useEffect, Fragment } from 'react';
import { toast } from 'sonner';
import { ArrowLeft, Save, RotateCcw, ExternalLink, Trash2, Copy, Check } from 'lucide-react';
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
  if (!iso) return '\u2014';
  return new Date(iso).toLocaleString();
}

/** Keys accepted by the PATCH /admin/api/passes/:id endpoint. */
const EDITABLE_STUDENT_KEYS = new Set([
  'first_name', 'last_name', 'student_shortcode', 'short_id',
  'birthdate', 'valid_from', 'valid_until',
  'school_name', 'school_url', 'verification_url',
]);

/** Image URL keys stored in studentData at creation time (read-only snapshot). */
const IMAGE_URL_KEYS = new Set([
  'logo_url', 'logo_2x_url', 'thumbnail_url', 'thumbnail_2x_url',
  'strip_url', 'strip_2x_url', 'strip_3x_url', 'icon_url', 'hero_url',
]);

function toLabel(key: string): string {
  return key
    .replace(/_url$/, '')
    .replace(/_2x$/, ' @2x')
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
  const [copiedField, setCopiedField]     = useState<string | null>(null);

  // Dialog state for delete / reissue / purge
  const [deleteOpen, setDeleteOpen]   = useState(false);
  const [reissueOpen, setReissueOpen] = useState(false);
  const [reissueLinks, setReissueLinks] = useState<ReissueLinksResponse | null>(null);
  const [purgeOpen, setPurgeOpen] = useState(false);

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
          .filter(([key]) => EDITABLE_STUDENT_KEYS.has(key))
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

  function handleCopy(text: string, field: string) {
    void navigator.clipboard.writeText(text).then(() => {
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    });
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

  const purgeMutation = useMutation({
    mutationFn: () => apiFetch(`/admin/api/passes/${passId}/purge`, { method: 'DELETE' }),
    onSuccess: () => void navigate({ to: '/passes' }),
    onError: (err: Error) => toast.error(`Purge failed: ${err.message}`),
  });

  // ── Navigation guard ──────────────────────────────────────────────────────

  const { status: blockerStatus, proceed, reset: resetBlocker } = useBlocker({
    shouldBlockFn: () => isDirty,
    withResolver: true,
    enableBeforeUnload: true,
  });

  // ── Render ────────────────────────────────────────────────────────────────

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="skeleton h-6 w-32" />
        <div className="skeleton h-8 w-48" />
        <div className="grid gap-4 lg:grid-cols-5">
          <div className="lg:col-span-3 space-y-4">
            {[...Array(4)].map((_, i) => <div key={i} className="skeleton h-12 w-full" />)}
          </div>
          <div className="lg:col-span-2"><div className="skeleton h-80 w-full" /></div>
        </div>
      </div>
    );
  }

  if (error || !pass) {
    return <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">Failed to load pass.</div>;
  }

  const appleBadge  = platformBadgeProps(pass.appleStatus);
  const googleBadge = platformBadgeProps(pass.googleStatus);

  return (
    <div className="flex flex-col h-full -m-8">

      {/* Sticky header */}
      <div className="sticky top-0 z-10 bg-card/80 backdrop-blur-xl border-b border-border/60 px-8 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            to="/passes"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Passes
          </Link>
          <span className="text-border">/</span>
          <span className="text-sm font-medium truncate font-mono">{pass.externalId}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={handleDiscard}
            disabled={!isDirty}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Discard
          </Button>
          <Button
            size="sm"
            onClick={() => setConfirmOpen(true)}
            disabled={saveMutation.isPending || !isDirty}
            className="relative"
          >
            {isDirty && (
              <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-card" />
            )}
            <Save className="h-3.5 w-3.5" />
            Save + Push
          </Button>
        </div>
      </div>

      {/* 60/40 split */}
      <div className="flex flex-1 overflow-hidden lg:flex-row flex-col">

        {/* Form pane — 60% */}
        <div className="lg:w-3/5 w-full overflow-auto p-8">

          {/* Section 1 — Student Information (editable) */}
          <section className="mb-8">
            <h2 className="text-lg font-semibold mb-4">Student Information</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {Object.entries(formValues).map(([key, value]) => (
                <div key={key} className="grid gap-1.5">
                  <Label htmlFor={`field-${key}`}>{toLabel(key)}</Label>
                  <Input
                    id={`field-${key}`}
                    value={value}
                    onChange={e => handleFieldChange(key, e.target.value)}
                    className={formValues[key] !== initialValues[key] ? 'ring-2 ring-amber-400/60 border-amber-400/40' : ''}
                  />
                </div>
              ))}
            </div>
          </section>

          {/* Section 2 — Pass Details (read-only) */}
          <section className="mb-8 rounded-xl border border-border bg-muted/30 p-6">
            <h2 className="text-lg font-semibold mb-4">Pass Details</h2>

            {/* IDs & Theme */}
            <dl className="grid grid-cols-[140px_1fr] gap-x-4 gap-y-2.5 text-sm mb-4">
              <dt className="text-muted-foreground">Pass ID</dt>
              <dd className="font-mono text-xs break-all">{pass.id}</dd>
              <dt className="text-muted-foreground">External ID</dt>
              <dd className="font-mono text-xs">{pass.externalId}</dd>
              <dt className="text-muted-foreground">Theme</dt>
              <dd>
                <Link to="/themes/$themeId/edit" params={{ themeId: pass.themeId }} className="text-sm text-primary hover:underline inline-flex items-center gap-1">
                  {pass.themeId}
                  <ExternalLink className="h-3 w-3" />
                </Link>
              </dd>
            </dl>

            {/* Image URLs (from creation snapshot) */}
            {(() => {
              const imageEntries = Object.entries(pass.studentData)
                .filter(([key]) => IMAGE_URL_KEYS.has(key))
                .filter(([, val]) => val);
              if (imageEntries.length === 0) return null;
              return (
                <div className="border-t border-border/60 pt-4 mb-4">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Image URLs</p>
                  <dl className="grid grid-cols-[140px_1fr] gap-x-4 gap-y-1.5 text-xs">
                    {imageEntries.map(([key, val]) => (
                      <Fragment key={key}>
                        <dt className="text-muted-foreground">{toLabel(key)}</dt>
                        <dd className="font-mono truncate" title={String(val)}>{String(val)}</dd>
                      </Fragment>
                    ))}
                  </dl>
                </div>
              );
            })()}

            {/* Platform Status + Timestamps side-by-side */}
            <div className="border-t border-border/60 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Platform Status</p>
                <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2.5 text-sm items-center">
                  <span className="text-muted-foreground">Apple</span>
                  <div>
                    <Badge label={appleBadge.label} variant={appleBadge.variant} />
                    {pass.appleStatus === 'failed' && pass.appleError && (
                      <p className="mt-1 text-xs text-rose-600">{pass.appleError.message}</p>
                    )}
                  </div>
                  <span className="text-muted-foreground">Google</span>
                  <div>
                    <Badge label={googleBadge.label} variant={googleBadge.variant} />
                    {pass.googleStatus === 'failed' && pass.googleError && (
                      <p className="mt-1 text-xs text-rose-600">{pass.googleError.message}</p>
                    )}
                  </div>
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Timestamps</p>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
                  <dt className="text-muted-foreground">Created</dt>
                  <dd className="tabular-nums">{formatDate(pass.createdAt)}</dd>
                  <dt className="text-muted-foreground">Updated</dt>
                  <dd className="tabular-nums">{formatDate(pass.updatedAt)}</dd>
                  <dt className="text-muted-foreground">Voided</dt>
                  <dd className="tabular-nums">{formatDate(pass.voidedAt)}</dd>
                  <dt className="text-muted-foreground">Apple Downloaded</dt>
                  <dd className="tabular-nums">{formatDate(pass.appleDownloadedAt)}</dd>
                  <dt className="text-muted-foreground">Google Installed</dt>
                  <dd className="tabular-nums">{formatDate(pass.googleInstalledAt)}</dd>
                </dl>
              </div>
            </div>
          </section>

          {/* Section 3 — Actions */}
          <section className="flex gap-3">
            <Button
              variant="default"
              disabled={reissueMutation.isPending}
              onClick={() => reissueMutation.mutate()}
            >
              <ExternalLink className="h-4 w-4" />
              {reissueMutation.isPending ? 'Loading...' : 'Reissue Links'}
            </Button>
            <Button
              variant="destructive"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-4 w-4" />
              Delete
            </Button>
            {(pass.status === 'expired' || pass.status === 'voided') && (
              <Button
                variant="destructive"
                onClick={() => setPurgeOpen(true)}
              >
                <Trash2 className="h-4 w-4" />
                Purge
              </Button>
            )}
          </section>
        </div>

        {/* Preview pane — 40% */}
        <div className="lg:w-2/5 w-full overflow-auto p-8 border-l lg:border-l border-t lg:border-t-0 border-border/60 bg-muted/20">
          <div className="sticky top-4">
            <h2 className="text-lg font-semibold mb-4">Pass Preview</h2>
            {themeData ? (
              <PassPreviewWidget
                config={themeData.theme.config}
                studentData={formValues as Partial<Record<StudentFieldName, string>>}
              />
            ) : pass?.themeId ? (
              <div className="skeleton h-64 w-full" />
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
              <p className="text-sm font-medium mb-1.5"> Apple Wallet</p>
              <div className="flex gap-2 items-center">
                <input
                  readOnly
                  value={reissueLinks?.appleUrl ?? '\u2014'}
                  className="flex-1 rounded-lg border border-border bg-muted px-3 py-1.5 text-sm font-mono"
                />
                <Button
                  size="icon"
                  variant="outline"
                  disabled={!reissueLinks?.appleUrl}
                  onClick={() => reissueLinks?.appleUrl && handleCopy(reissueLinks.appleUrl, 'apple')}
                >
                  {copiedField === 'apple' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                </Button>
              </div>
            </div>
            <div>
              <p className="text-sm font-medium mb-1.5">Google Wallet</p>
              <div className="flex gap-2 items-center">
                <input
                  readOnly
                  value={reissueLinks?.googleUrl ?? '\u2014'}
                  className="flex-1 rounded-lg border border-border bg-muted px-3 py-1.5 text-sm font-mono"
                />
                <Button
                  size="icon"
                  variant="outline"
                  disabled={!reissueLinks?.googleUrl}
                  onClick={() => reissueLinks?.googleUrl && handleCopy(reissueLinks.googleUrl, 'google')}
                >
                  {copiedField === 'google' ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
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

      {/* Purge confirmation dialog */}
      <Dialog open={purgeOpen} onOpenChange={setPurgeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Purge Pass</DialogTitle>
            <DialogDescription>
              Permanently remove this pass record? This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setPurgeOpen(false)}
              disabled={purgeMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={purgeMutation.isPending}
              onClick={() => purgeMutation.mutate()}
            >
              {purgeMutation.isPending ? 'Purging...' : 'Purge'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
