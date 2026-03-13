import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/_platform/tenants')({
  component: () => <div className="p-4">Tenants (Phase 10)</div>,
});
