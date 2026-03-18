import { QrCode, RotateCcw } from 'lucide-react';
import type { ApplePassPreview, ThemeConfig } from '@/lib/preview/types';
import { ImageSlot } from './ImageSlot';

interface ApplePassCardProps {
  preview: ApplePassPreview;
  images?: ThemeConfig['images'];
  onFlipToBack: () => void;
  hasBackFields: boolean;
}

export function ApplePassCard({ preview, images, onFlipToBack, hasBackFields }: ApplePassCardProps) {
  const { generic, backgroundColor, foregroundColor, labelColor, logoText, logoLabel } = preview;

  return (
    <div
      className="relative w-[320px] rounded-[16px] shadow-xl overflow-hidden flex flex-col"
      style={{ backgroundColor }}
    >
      {/* Header strip (~48px) */}
      <div className="flex items-center justify-between px-3 pt-3 pb-2 gap-2" style={{ minHeight: '48px' }}>
        {/* Logo */}
        <ImageSlot
          url={images?.logo}
          label="Logo"
          className="h-[36px] w-[120px] object-contain"
        />
        {/* Logo text — sits to the right of the logo, left-aligned, grows to push header field right */}
        {logoText && (
          <div className="flex-1 min-w-0">
            {logoLabel && (
              <p className="text-[10px] uppercase tracking-wide" style={{ color: labelColor }}>
                {logoLabel}
              </p>
            )}
            <p className="text-sm font-semibold truncate" style={{ color: foregroundColor }}>
              {logoText}
            </p>
          </div>
        )}
        {/* Header field */}
        {generic.headerFields?.[0] && (
          <div className="text-right flex-shrink-0">
            <p className="text-[10px] uppercase tracking-wide" style={{ color: labelColor }}>
              {generic.headerFields[0].label}
            </p>
            <p className="text-sm font-semibold" style={{ color: foregroundColor }}>
              {generic.headerFields[0].value}
            </p>
          </div>
        )}
      </div>

      {/* Primary zone (~80px) */}
      {generic.primaryFields && generic.primaryFields.length > 0 && (
        <div className="flex items-start justify-between px-3 py-2 gap-2" style={{ minHeight: '80px' }}>
          <div className="flex-1 min-w-0">
            <p className="text-[10px] uppercase tracking-wide" style={{ color: labelColor }}>
              {generic.primaryFields[0].label}
            </p>
            <p className="text-2xl font-bold truncate" style={{ color: foregroundColor }}>
              {generic.primaryFields[0].value}
            </p>
          </div>
          {images?.thumbnail && (
            <ImageSlot
              url={images.thumbnail}
              label="Photo"
              className="w-[90px] h-[90px] rounded object-cover flex-shrink-0"
            />
          )}
        </div>
      )}

      {/* Secondary row (~44px) */}
      {generic.secondaryFields && generic.secondaryFields.length > 0 && (
        <div className="flex px-3 py-2 gap-4" style={{ minHeight: '44px' }}>
          {generic.secondaryFields.slice(0, 2).map((field) => (
            <div key={field.key} className="flex-1 min-w-0">
              <p className="text-[9px] uppercase tracking-wide" style={{ color: labelColor }}>
                {field.label}
              </p>
              <p className="text-sm truncate" style={{ color: foregroundColor }}>
                {field.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Auxiliary row (~44px) */}
      {generic.auxiliaryFields && generic.auxiliaryFields.length > 0 && (
        <div className="flex px-3 py-2 gap-4" style={{ minHeight: '44px' }}>
          {generic.auxiliaryFields.slice(0, 2).map((field) => (
            <div key={field.key} className="flex-1 min-w-0">
              <p className="text-[9px] uppercase tracking-wide" style={{ color: labelColor }}>
                {field.label}
              </p>
              <p className="text-sm truncate" style={{ color: foregroundColor }}>
                {field.value}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* QR placeholder zone (~120px) */}
      <div className="flex items-center justify-center py-4">
        <div className="flex items-center justify-center w-[100px] h-[100px] border-2 border-white/20 rounded-lg">
          <QrCode className="w-12 h-12 text-white/30" />
        </div>
      </div>

      {/* Flip button — only when back fields exist */}
      {hasBackFields && (
        <button
          onClick={onFlipToBack}
          className="absolute bottom-3 right-3 w-8 h-8 flex items-center justify-center rounded-full bg-white/20 hover:bg-white/30 transition-colors"
          aria-label="Show back of pass"
        >
          <RotateCcw className="w-4 h-4" style={{ color: foregroundColor }} />
        </button>
      )}
    </div>
  );
}
