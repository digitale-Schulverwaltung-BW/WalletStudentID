import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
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
  return value === null ? '—' : String(value);
}

function JobsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'jobs'],
    queryFn: () => apiFetch<JobsResponse>('/admin/api/jobs'),
    refetchInterval: 5000,
  });

  if (isLoading) return <div className="text-sm text-muted-foreground">Loading jobs...</div>;
  if (error) return <div className="text-sm text-red-600">{(error as Error).message}</div>;

  const jobs = data?.jobs ?? [];

  return (
    <div>
      <div className="flex items-center gap-3 mb-6">
        <h1 className="text-xl font-semibold">Bulk Jobs</h1>
        <span className="text-xs text-muted-foreground">(auto-refreshes every 5s)</span>
      </div>

      {jobs.length === 0 ? (
        <p className="text-sm text-muted-foreground">No bulk jobs found.</p>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="pb-2 pr-4 font-medium">Tenant</th>
              <th className="pb-2 pr-4 font-medium">Job ID</th>
              <th className="pb-2 pr-4 font-medium">Operation</th>
              <th className="pb-2 pr-4 font-medium">Status</th>
              <th className="pb-2 pr-4 font-medium">Total</th>
              <th className="pb-2 pr-4 font-medium">Processed</th>
              <th className="pb-2 pr-4 font-medium">Failed</th>
              <th className="pb-2 font-medium">Created</th>
            </tr>
          </thead>
          <tbody>
            {jobs.map((job) => {
              const badge = statusBadgeProps(job.status);
              return (
                <tr key={job.id} className="border-b last:border-0">
                  <td className="py-3 pr-4 text-muted-foreground">{job.tenantName ?? 'Unknown'}</td>
                  <td className="py-3 pr-4 font-mono text-xs">{job.id.slice(0, 8)}</td>
                  <td className="py-3 pr-4 capitalize">{job.operation}</td>
                  <td className="py-3 pr-4">
                    <Badge label={badge.label} variant={badge.variant} />
                  </td>
                  <td className="py-3 pr-4 text-muted-foreground">{formatNullable(job.total)}</td>
                  <td className="py-3 pr-4 text-muted-foreground">{formatNullable(job.succeeded)}</td>
                  <td className="py-3 pr-4 text-muted-foreground">{formatNullable(job.failed)}</td>
                  <td className="py-3 text-muted-foreground">
                    {new Date(job.createdAt).toLocaleString()}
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
