import { useState, useEffect } from 'react';
import { Image, ImageOff } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ImageSlotProps {
  url?: string;
  label: string;
  className?: string;
  /** CSS color for placeholder icons/text/borders. Defaults to white. */
  placeholderColor?: string;
}

export function ImageSlot({ url, label, className, placeholderColor = '#ffffff' }: ImageSlotProps) {
  const [broken, setBroken] = useState(false);

  // Reset broken state whenever the URL changes so a corrected URL gets a fresh load attempt.
  useEffect(() => { setBroken(false); }, [url]);

  // No URL provided — show dashed empty slot
  if (!url) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center gap-1 border-2 border-dashed rounded',
          className,
        )}
        style={{ borderColor: `color-mix(in srgb, ${placeholderColor} 30%, transparent)` }}
      >
        <Image className="w-5 h-5" style={{ color: `color-mix(in srgb, ${placeholderColor} 50%, transparent)` }} />
        <span className="text-xs" style={{ color: `color-mix(in srgb, ${placeholderColor} 50%, transparent)` }}>{label}</span>
      </div>
    );
  }

  // URL provided but broken — show error icon (no img tag to prevent loop)
  if (broken) {
    return (
      <div
        className={cn(
          'flex flex-col items-center justify-center gap-1 rounded',
          className,
        )}
        style={{ backgroundColor: `color-mix(in srgb, ${placeholderColor} 10%, transparent)` }}
      >
        <ImageOff className="w-5 h-5" style={{ color: `color-mix(in srgb, ${placeholderColor} 40%, transparent)` }} />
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
