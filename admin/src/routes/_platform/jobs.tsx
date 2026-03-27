import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { Layers, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';
import { Badge } from '@/components/ui/badge';

export const Route = createFileRoute('/_platform/jobs')({
  component: JobsPage,
});

interface Job {
  id: string;
  tenantId: string;
  tenantName: string | null;
  operation: 'create' | 'update' | 'delete';
  status: 'queued' | 'processing' | 'completed' | 'failed';
  total: number | null;
  succeeded: number | null;
  failed: number | null;
  createdAt: string;
}

interface JobsResponse {
  jobs: Job[];
}

function statusBadgeProps(status: Job['status']): { label: string; variant: 'green' | 'yellow' | 'red' | 'neutral' } {
  switch (status) {
    case 'queued':
      return { label: 'Queued', variant: 'neutral' };
    case 'processing':
      return { label: 'Processing', variant: 'yellow' };
    case 'completed':
      return { label: 'Completed', variant: 'green' };
    case 'failed':
      return { label: 'Failed', variant: 'red' };
  }
}

function formatNullable(value: number | null): string {
  return value === null ? '\u2014' : String(value);
}

function JobsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'jobs'],
    queryFn: () => apiFetch<JobsResponse>('/admin/api/jobs'),
    refetchInterval: 5000,
  });

  const jobs = data?.jobs ?? [];

  return (
    <div>
      {/* Page header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Bulk Jobs</h1>
          <p className="mt-1 text-sm text-muted-foreground">Monitor batch operations across tenants</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <RefreshCw className="h-3 w-3 animate-spin" style={{ animationDuration: '3s' }} />
          Auto-refreshes every 5s
        </div>
      </div>

      {isLoading ? (
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="flex items-center gap-4 border-b border-border/60 px-5 py-4 last:border-0">
              <div className="skeleton h-4 w-32" />
              <div className="skeleton h-4 w-20" />
              <div className="skeleton h-5 w-24" />
              <div className="skeleton h-4 w-16" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{(error as Error).message}</div>
      ) : jobs.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-card py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-muted mb-4">
            <Layers className="h-6 w-6 text-muted-foreground" />
          </div>
          <p className="text-sm font-medium text-foreground">No bulk jobs found</p>
          <p className="mt-1 text-sm text-muted-foreground">Jobs will appear here when batch operations are triggered.</p>
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/60 bg-muted/40">
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Tenant</th>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Job ID</th>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Operation</th>
                <th className="px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status</th>
                <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Total</th>
                <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Processed</th>
                <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Failed</th>
                <th className="px-5 py-3 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">Created</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => {
                const badge = statusBadgeProps(job.status);
                return (
                  <tr key={job.id} className="border-b border-border/40 last:border-0 hover:bg-muted/30 transition-colors">
                    <td className="px-5 py-3.5 font-medium">{job.tenantName ?? 'Unknown'}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-muted-foreground">{job.id.slice(0, 8)}</td>
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 text-xs font-medium capitalize">{job.operation}</span>
                    </td>
                    <td className="px-5 py-3.5">
                      <Badge label={badge.label} variant={badge.variant} />
                    </td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-muted-foreground">{formatNullable(job.total)}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-muted-foreground">{formatNullable(job.succeeded)}</td>
                    <td className="px-5 py-3.5 text-right tabular-nums text-muted-foreground">{formatNullable(job.failed)}</td>
                    <td className="px-5 py-3.5 text-right text-muted-foreground">
                      {new Date(job.createdAt).toLocaleString()}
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
