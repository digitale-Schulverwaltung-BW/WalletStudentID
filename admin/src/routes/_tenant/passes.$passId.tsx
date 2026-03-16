import { createFileRoute, useNavigate, Link } from '@tanstack/react-router';
import { useQuery, useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';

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

const HIDDEN_STUDENT_KEYS = new Set([
  'authToken',
  'logo_url', 'logo_2x_url',
  'thumbnail_url', 'thumbnail_2x_url',
  'icon_url', 'hero_url',
]);

function toLabel(key: string): string {
  return key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

// ── Component ─────────────────────────────────────────────────────────────────

function PassDetailPage() {
  const { passId } = Route.useParams();
  const navigate = useNavigate();

  // Dialog state
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [reissueOpen, setReissueOpen] = useState(false);
  const [reissueLinks, setReissueLinks] = useState<ReissueLinksResponse | null>(null);

  // ── Data fetching ──────────────────────────────────────────────────────────

  const { data: pass, isLoading, error } = useQuery({
    queryKey: ['tenant', 'passes', passId],
    queryFn: () => apiFetch<{ pass: PassDetail }>(`/admin/api/passes/${passId}`).then(r => r.pass),
  });

  // ── Mutations ─────────────────────────────────────────────────────────────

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

  // ── Render ────────────────────────────────────────────────────────────────

  if (isLoading) {
    return <div className="text-sm text-muted-foreground">Loading pass...</div>;
  }

  if (error || !pass) {
    return <div className="text-sm text-red-600">Failed to load pass.</div>;
  }

  const appleBadge   = platformBadgeProps(pass.appleStatus);
  const googleBadge  = platformBadgeProps(pass.googleStatus);

  return (
    <div className="max-w-2xl">
      {/* Back navigation */}
      <Link
        to="/passes"
        className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground mb-6"
      >
        &larr; Back to Passes
      </Link>

      {/* Page header */}
      <div className="mb-8">
        <h1 className="text-xl font-semibold">Pass Detail</h1>
        <p className="text-sm text-muted-foreground mt-1 font-mono">{pass.externalId}</p>
        <p className="text-xs text-muted-foreground mt-0.5 font-mono">ID: {pass.id}</p>
      </div>

      {/* Section 1 — Student Information */}
      <section className="mb-8">
        <h2 className="text-base font-semibold mb-3">Student Information</h2>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
          {Object.entries(pass.studentData)
            .filter(([key]) => !HIDDEN_STUDENT_KEYS.has(key))
            .map(([key, value]) => (
            <div key={key} className="contents">
              <dt className="text-muted-foreground font-medium">{toLabel(key)}</dt>
              <dd>{String(value ?? '—')}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Section 2 — Platform Status */}
      <section className="mb-8">
        <h2 className="text-base font-semibold mb-3">Platform Status</h2>
        <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
          {/* Apple Wallet */}
          <div className="font-medium text-muted-foreground">Apple Wallet</div>
          <div>
            <Badge label={appleBadge.label} variant={appleBadge.variant} />
            {pass.appleStatus === 'failed' && pass.appleError && (
              <p className="mt-1 text-xs text-red-600">{pass.appleError.message}</p>
            )}
          </div>
          {/* Google Wallet */}
          <div className="font-medium text-muted-foreground">Google Wallet</div>
          <div>
            <Badge label={googleBadge.label} variant={googleBadge.variant} />
            {pass.googleStatus === 'failed' && pass.googleError && (
              <p className="mt-1 text-xs text-red-600">{pass.googleError.message}</p>
            )}
          </div>
        </div>
      </section>

      {/* Section 3 — Timestamps */}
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
            {/* Apple Wallet */}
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
            {/* Google Wallet */}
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
