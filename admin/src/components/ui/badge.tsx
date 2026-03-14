import { cn } from '@/lib/utils';

const variantClasses = {
  green: 'bg-green-100 text-green-800',
  yellow: 'bg-yellow-100 text-yellow-800',
  red: 'bg-red-100 text-red-800',
  neutral: 'bg-gray-100 text-gray-600',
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
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium',
        variantClasses[variant],
        className,
      )}
    >
      {label}
    </span>
  );
}
