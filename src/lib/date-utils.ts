/** Format an ISO date string as MM/YYYY (e.g. "2025-08-31T23:59:59Z" → "08/2025"). */
export function formatDateMmYyyy(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-US', { month: '2-digit', year: 'numeric' });
}

/** Format an ISO date string as DD.MM.YYYY (e.g. "2000-01-15" → "15.01.2000"). */
export function formatDateDdMmYyyy(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
}
