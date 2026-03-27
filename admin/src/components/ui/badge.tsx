import { cn } from '@/lib/utils';

const variantClasses = {
  green: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20',
  yellow: 'bg-amber-50 text-amber-700 ring-1 ring-amber-600/20',
  red: 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20',
  neutral: 'bg-slate-100 text-slate-500 ring-1 ring-slate-400/20',
};

const dotClasses = {
  green: 'bg-emerald-500',
  yellow: 'bg-amber-500',
  red: 'bg-rose-500',
  neutral: 'bg-slate-400',
};

interface BadgeProps {
  label: string;
  variant: 'green' | 'yellow' | 'red' | 'neutral';
  className?: string;
}

export function Badge({ label, variant, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium',
        variantClasses[variant],
        className,
      )}
    >
      <span className={cn('h-1.5 w-1.5 rounded-full', dotClasses[variant])} />
      {label}
    </span>
  );
}
