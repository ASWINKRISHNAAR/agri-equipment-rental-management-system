export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    AVAILABLE: 'bg-emerald-100 text-emerald-800',
    PAID: 'bg-emerald-100 text-emerald-800',
    COMPLETED: 'bg-emerald-100 text-emerald-800',
    CONVERTED: 'bg-emerald-100 text-emerald-800',
    APPROVED: 'bg-emerald-100 text-emerald-800',
    SETTLED: 'bg-emerald-100 text-emerald-800',
    ASSIGNED: 'bg-blue-100 text-blue-800',
    IN_PROGRESS: 'bg-blue-100 text-blue-800',
    CONFIRMED: 'bg-indigo-100 text-indigo-800',
    PARTIALLY_PAID: 'bg-amber-100 text-amber-800',
    PARTIAL: 'bg-amber-100 text-amber-800',
    RESCHEDULED: 'bg-amber-100 text-amber-800',
    ENQUIRY: 'bg-amber-100 text-amber-800',
    OPEN: 'bg-amber-100 text-amber-800',
    ISSUED: 'bg-amber-100 text-amber-800',
    MAINTENANCE: 'bg-red-100 text-red-800',
    CANCELLED: 'bg-slate-200 text-slate-700',
    LOST: 'bg-slate-200 text-slate-700',
  };
  return (
    <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${styles[status] || 'bg-slate-100 text-slate-700'}`}>
      {status}
    </span>
  );
}
