/** Format an ISO date string as MM/YYYY (e.g. "2025-08-31" → "08/2025"). */
export function formatDateMmYyyy(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-US', { month: '2-digit', year: 'numeric' });
}
