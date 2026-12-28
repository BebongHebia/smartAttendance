interface StatusTextProps {
  status: string;
}

const STATUS_STYLE: Record<string, string> = {
  Active: 'text-emerald-700',
  Present: 'text-emerald-700',
  Submitted: 'text-blue-700',
  Open: 'text-amber-700',
  Late: 'text-amber-700',
  Inactive: 'text-slate-500',
  Archived: 'text-slate-500',
  Locked: 'text-slate-700',
  Excused: 'text-slate-600',
  Transferred: 'text-amber-700',
  Graduated: 'text-blue-700',
  Scheduled: 'text-blue-700',
  'Expiring Soon': 'text-amber-700',
  Expired: 'text-red-700',
  Absent: 'text-red-700',
};

export function StatusText({ status }: StatusTextProps) {
  const colorClass = STATUS_STYLE[status] ?? 'text-slate-600';
  return (
    <span className={`text-xs font-semibold tracking-tight ${colorClass}`}>
      {status}
    </span>
  );
}
