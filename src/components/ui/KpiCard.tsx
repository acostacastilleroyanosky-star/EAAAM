import type { LucideIcon } from 'lucide-react';

interface KpiCardProps {
  title: string;
  value: string;
  meta: string;
  icon: LucideIcon;
  onClick?: () => void;
  compact?: boolean;
}

export function KpiCard({
  title,
  value,
  meta,
  icon: Icon,
  onClick,
  compact = false,
}: KpiCardProps) {
  const interactiveClasses = onClick
    ? 'cursor-pointer hover:border-slate-300 hover:bg-slate-50/60 focus-visible:outline-2 focus-visible:outline-blue-600'
    : '';

  const content = (
    <div className={`flex items-start justify-between ${compact ? 'gap-2' : 'gap-3'}`}>
      <div className="min-w-0 flex-1">
        <p
          className={`font-medium text-slate-500 ${
            compact ? 'text-[11px] leading-tight truncate' : 'text-xs'
          }`}
          title={title}
        >
          {title}
        </p>
        <p
          className={`font-mono font-semibold tracking-tight text-slate-900 tabular-nums ${
            compact ? 'mt-1 text-lg leading-tight' : 'mt-2 text-2xl'
          }`}
        >
          {value}
        </p>
        <p
          className={`text-slate-500 ${
            compact ? 'mt-0.5 text-[10px] leading-tight truncate' : 'mt-2 text-xs'
          }`}
          title={meta}
        >
          {meta}
        </p>
      </div>
      <div
        className={`flex shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-[#1E3A5F] ${
          compact ? 'h-7 w-7' : 'h-9 w-9'
        }`}
      >
        <Icon className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden="true" />
      </div>
    </div>
  );

  const paddingClass = compact ? 'px-3 py-2.5' : 'p-4';

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`w-full rounded-xl border border-slate-200 bg-white ${paddingClass} text-left transition-colors ${interactiveClasses}`}
      >
        {content}
      </button>
    );
  }

  return (
    <div className={`rounded-xl border border-slate-200 bg-white ${paddingClass}`}>
      {content}
    </div>
  );
}
