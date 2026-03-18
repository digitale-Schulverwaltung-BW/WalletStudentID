import { useState, useEffect } from 'react';
import { Image, ImageOff } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ImageSlotProps {
  url?: string;
  label: string;
  className?: string;
}

export function ImageSlot({ url, label, className }: ImageSlotProps) {
  const [broken, setBroken] = useState(false);

  // Reset broken state whenever the URL changes so a corrected URL gets a fresh load attempt.
  useEffect(() => { setBroken(false); }, [url]);

  // No URL provided — show dashed empty slot
  if (!url) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center gap-1 border-2 border-dashed border-white/30 rounded',
          className,
        )}
      >
        <Image className="w-5 h-5 text-white/50" />
        <span className="text-xs text-white/50">{label}</span>
      </div>
    );
  }

  // URL provided but broken — show error icon (no img tag to prevent loop)
  if (broken) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center gap-1 rounded bg-white/10',
          className,
        )}
      >
        <ImageOff className="w-5 h-5 text-white/40" />
      </div>
    );
  }

  // URL provided and not broken — render img
  return (
    <img
      src={url}
      alt={label}
      onError={() => setBroken(true)}
      className={cn('object-contain', className)}
    />
  );
}
