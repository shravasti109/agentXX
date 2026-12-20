import { useEffect, useState } from 'react';

interface CountdownTimerProps {
  deadlineIso: string;
  status: string;
  deductionUsd?: number;
  compact?: boolean;
}

export function CountdownTimer({
  deadlineIso,
  status,
  deductionUsd = 0,
  compact = false,
}: CountdownTimerProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  if (status === 'resolved') {
    return (
      <span className="font-mono text-xs text-emerald-700 tabular-nums whitespace-nowrap">
        Resolved in SLA
      </span>
    );
  }
  if (status === 'rejected_fraud') {
    return (
      <span className="font-mono text-xs text-slate-500 tabular-nums whitespace-nowrap">
        Closed (Fraud)
      </span>
    );
  }

  const diffMs = new Date(deadlineIso).getTime() - now;
  const overdue = diffMs <= 0;
  const absMs = Math.abs(diffMs);

  const days = Math.floor(absMs / (24 * 3600 * 1000));
  const hours = Math.floor((absMs % (24 * 3600 * 1000)) / (3600 * 1000));
  const minutes = Math.floor((absMs % (3600 * 1000)) / (60 * 1000));
  const seconds = Math.floor((absMs % (60 * 1000)) / 1000);

  const pad = (n: number) => String(n).padStart(2, '0');
  const formatted = `${days}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`;

  if (overdue) {
    return (
      <div className={compact ? 'inline-flex items-center gap-2' : 'space-y-0.5'}>
        <span className="font-mono text-xs font-semibold text-red-700 tabular-nums whitespace-nowrap">
          OVERDUE -{formatted}
        </span>
        {!compact && (
          <div className="text-[11px] font-medium text-red-600">
            Salary deduction triggered: ${Math.max(150, deductionUsd)}
          </div>
        )}
      </div>
    );
  }

  const warning = days < 2;
  return (
    <div className={compact ? 'inline-flex items-center' : 'space-y-0.5'}>
      <span
        className={`font-mono text-xs font-medium tabular-nums whitespace-nowrap ${
          warning ? 'text-amber-700' : 'text-slate-800'
        }`}
      >
        {formatted}
      </span>
      {!compact && (
        <div className="text-[11px] text-slate-500">
          5-day SLA countdown before salary deduction
        </div>
      )}
    </div>
  );
}
