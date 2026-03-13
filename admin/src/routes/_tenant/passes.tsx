import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/_tenant/passes')({
  component: () => <div className="p-4">Passes (Phase 11)</div>,
});
