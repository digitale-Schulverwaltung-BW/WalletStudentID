import { ChevronLeft } from 'lucide-react';
import type { ApplePassField } from '@/lib/preview/types';

interface AppleBackCardProps {
  fields: ApplePassField[];
  onFlipToFront: () => void;
}

export function AppleBackCard({ fields, onFlipToFront }: AppleBackCardProps) {
  return (
    <div className="w-[320px] rounded-[16px] shadow-xl bg-white p-4 overflow-y-auto" style={{ maxHeight: '420px' }}>
      {/* Show Front button */}
      <button
        onClick={onFlipToFront}
        className="flex items-center gap-1 text-sm text-blue-600 hover:text-blue-800 mb-3 transition-colors"
        aria-label="Show front of pass"
      >
        <ChevronLeft className="w-4 h-4" />
        Show Front
      </button>

      {/* Back fields list */}
      <div className="divide-y divide-gray-100">
        {fields.map((field) => (
          <div key={field.key} className="py-2">
            <p className="text-[10px] uppercase tracking-wide text-gray-500">{field.label}</p>
            <p className="text-sm text-gray-900 mt-0.5">{field.value}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
