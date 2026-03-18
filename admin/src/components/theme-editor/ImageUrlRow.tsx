import { useState } from 'react';

import { Input } from '@/components/ui/input';

interface ImageUrlRowProps {
  label: string;
  value: string;
  onChange: (url: string) => void;
}

type ImageStatus = 'idle' | 'ok' | 'error';

export function ImageUrlRow({ label, value, onChange }: ImageUrlRowProps) {
  const [status, setStatus] = useState<ImageStatus>('idle');

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-3">
        <span className="w-24 text-sm font-medium">{label}</span>
        <Input
          value={value}
          onChange={(e) => {
            setStatus('idle');
            onChange(e.target.value);
          }}
          placeholder="https://..."
          className="flex-1"
        />
      </div>

      {value && (
        <img
          src={value}
          alt=""
          className="hidden"
          onLoad={() => setStatus('ok')}
          onError={() => setStatus('error')}
        />
      )}

      {status === 'ok' && value && (
        <img src={value} alt="" className="mt-1 h-12 w-auto border rounded" />
      )}

      {status === 'error' && (
        <p className="text-xs text-red-500 mt-1">Image could not be loaded</p>
      )}
    </div>
  );
}
