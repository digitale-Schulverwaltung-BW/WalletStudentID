import { useState, useEffect } from 'react';

import { Input } from '@/components/ui/input';

interface ImageUrlRowProps {
  label: string;
  value: string;
  onChange: (url: string) => void;
}

type ImageStatus = 'idle' | 'ok' | 'error';

export function ImageUrlRow({ label, value, onChange }: ImageUrlRowProps) {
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
    const img = new Image();
    img.onload = () => setStatus('ok');
    img.onerror = () => setStatus('error');
    img.src = value;
  }, [value]);

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-3">
        <span className="w-24 text-sm font-medium">{label}</span>
        <Input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="https://..."
          className="flex-1"
        />
      </div>

      {status === 'ok' && value && (
        <img src={value} alt="" className="mt-1 h-12 w-auto self-start border rounded" />
      )}

      {status === 'error' && (
        <p className="text-xs text-red-500 mt-1">Image could not be loaded</p>
      )}
    </div>
  );
}
