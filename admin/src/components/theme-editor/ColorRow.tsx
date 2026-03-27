import { useEffect, useState } from 'react';

import { Input } from '@/components/ui/input';
import { isValidHex } from './theme-form-utils';

interface ColorRowProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  badge?: string;
}

export function ColorRow({ label, value, onChange, badge }: ColorRowProps) {
  const [textValue, setTextValue] = useState(value);

  // Sync textValue when external value changes (e.g. tab switch / reset)
  useEffect(() => {
    setTextValue(value);
  }, [value]);

  return (
    <div className="flex items-center gap-3">
      <span className="w-24 text-sm font-medium flex flex-col items-start gap-0.5">
        <span>{label}</span>
        {badge && (
          <span className="text-[10px] font-normal text-muted-foreground border rounded px-1 py-px leading-tight">
            {badge}
          </span>
        )}
      </span>

      <input
        type="color"
        value={isValidHex(value) ? value : '#000000'}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-12 cursor-pointer rounded-lg border border-border bg-card shadow-sm p-0.5"
      />

      <Input
        value={textValue}
        onChange={(e) => {
          const val = e.target.value;
          setTextValue(val);
          if (isValidHex(val)) {
            onChange(val);
          }
        }}
        className={isValidHex(textValue) ? '' : 'border-red-500'}
        placeholder="#rrggbb"
      />
    </div>
  );
}
