import { useState, useEffect } from 'react';
import { Image, ImageOff } from 'lucide-react';

import { Input } from '@/components/ui/input';

interface ImageUrlRowProps {
  label: string;
  hint?: string;
  value: string;
  onChange: (url: string) => void;
}

type ImageStatus = 'idle' | 'ok' | 'error';

export function ImageUrlRow({ label, hint, value, onChange }: ImageUrlRowProps) {
  const [status, setStatus] = useState<ImageStatus>('idle');

  // Use a fresh Image() per URL value so that correcting a broken URL always
  // triggers a new load attempt — reusing the same <img> src attribute can
  // cause browsers to skip the load event after a prior error on the same element.
  useEffect(() => {
    if (!value) {
      setStatus('idle');
      return;
    }
    setStatus('idle');
    const img = new window.Image();
    img.onload = () => setStatus('ok');
    img.onerror = () => setStatus('error');
    img.src = value;
  }, [value]);

  return (
    <div className="flex items-start gap-3 rounded-lg border border-border/60 bg-card p-3">
      {/* Image preview square */}
      <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/40 bg-muted/50">
        {status === 'ok' && value ? (
          <img src={value} alt={label} className="h-full w-full object-contain" />
        ) : status === 'error' ? (
          <ImageOff className="h-5 w-5 text-rose-400" />
        ) : (
          <Image className="h-5 w-5 text-muted-foreground/40" />
        )}
      </div>

      {/* Label + input */}
      <div className="flex flex-1 flex-col gap-1.5 min-w-0">
        <div className="flex items-baseline gap-1.5">
          <span className="text-xs font-semibold text-muted-foreground">{label}</span>
          {hint && <span className="text-[10px] text-muted-foreground/50 tabular-nums">{hint}</span>}
        </div>
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://..."
          className="h-8 text-xs"
        />
        {status === 'error' && (
          <p className="text-[11px] text-rose-500">Image could not be loaded</p>
        )}
      </div>
    </div>
  );
}
