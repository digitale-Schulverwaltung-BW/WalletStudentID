import { QrCode, RotateCcw } from 'lucide-react';
import type { ApplePassPreview, AppleFieldArrays, ThemeConfig } from '@/lib/preview/types';
import { ImageSlot } from './ImageSlot';

interface ApplePassCardProps {
  preview: ApplePassPreview;
  images?: ThemeConfig['images'];
  onFlipToBack: () => void;
  hasBackFields: boolean;
}

export function ApplePassCard({ preview, images, onFlipToBack, hasBackFields }: ApplePassCardProps) {
  const { passStyle, backgroundColor, foregroundColor, labelColor, logoText, barcodeAltText } = preview;

  // Extract field arrays from the style-keyed property
  const fields: AppleFieldArrays = passStyle === 'storeCard'
    ? (preview.storeCard ?? {})
    : (preview.generic ?? {});

  const isStoreCard = passStyle === 'storeCard';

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
          placeholderColor={foregroundColor}
        />
        {/* Logo text — sits to the right of the logo, left-aligned, grows to push header field right.
            Note: Apple Wallet renders logoText as a plain string with no label support.
            logoLabel is intentionally not rendered here to match actual pass behaviour. */}
        {logoText && (
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold truncate" style={{ color: foregroundColor }}>
              {logoText}
            </p>
          </div>
        )}
        {/* Header fields — generic: max 1, storeCard: up to 3 */}
        {[...(fields.headerFields ?? [])].reverse().map((field) => (
          <div key={field.key} className="text-right flex-shrink-0">
            <p className="text-[10px] uppercase tracking-wide" style={{ color: labelColor }}>
              {field.label}
            </p>
            <p className="text-sm font-semibold" style={{ color: foregroundColor }}>
              {field.value}
            </p>
          </div>
        ))}
      </div>

      {/* Strip image — storeCard only, full width below header */}
      {isStoreCard && (images?.strip || preview.stripUrl) && (
        <ImageSlot
          url={images?.strip ?? preview.stripUrl}
          label="Strip"
          className="w-full h-[100px] object-cover"
          placeholderColor={foregroundColor}
        />
      )}

      {/* Primary zone (~80px) — generic only; storeCard uses strip image instead */}
      {!isStoreCard && fields.primaryFields && fields.primaryFields.length > 0 && (
        <div className="flex items-start justify-between px-3 py-2 gap-2" style={{ minHeight: '80px' }}>
          <div className="flex-1 min-w-0">
            <p className="text-[10px] uppercase tracking-wide" style={{ color: labelColor }}>
              {fields.primaryFields[0].label}
            </p>
            <p className="text-2xl font-bold truncate" style={{ color: foregroundColor }}>
              {fields.primaryFields[0].value}
            </p>
          </div>
          {(images?.thumbnail || preview.thumbnailUrl) && (
            <ImageSlot
              url={images?.thumbnail ?? preview.thumbnailUrl}
              label="Photo"
              className="w-[90px] h-[90px] rounded object-contain flex-shrink-0"
              placeholderColor={foregroundColor}
            />
          )}
        </div>
      )}

      {isStoreCard ? (
        // storeCard: secondary + auxiliary share one horizontal row (max 4 total)
        ((fields.secondaryFields?.length ?? 0) + (fields.auxiliaryFields?.length ?? 0)) > 0 && (
          <div className="flex px-3 py-2 gap-4" style={{ minHeight: '44px' }}>
            {[...(fields.secondaryFields ?? []), ...(fields.auxiliaryFields ?? [])].slice(0, 4).map((field) => (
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
        )
      ) : (
        <>
          {/* Secondary row (~44px) */}
          {fields.secondaryFields && fields.secondaryFields.length > 0 && (
            <div className="flex px-3 py-2 gap-4" style={{ minHeight: '44px' }}>
              {fields.secondaryFields.slice(0, 2).map((field) => (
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
          {fields.auxiliaryFields && fields.auxiliaryFields.length > 0 && (
            <div className="flex px-3 py-2 gap-4" style={{ minHeight: '44px' }}>
              {fields.auxiliaryFields.slice(0, 2).map((field) => (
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
        </>
      )}

      {/* QR placeholder zone (~120px) */}
      <div className="flex flex-col items-center justify-center py-4 gap-1">
        <div
          className="flex items-center justify-center w-[100px] h-[100px] rounded-lg"
          style={{ border: `2px solid color-mix(in srgb, ${foregroundColor} 20%, transparent)` }}
        >
          <QrCode className="w-12 h-12" style={{ color: `color-mix(in srgb, ${foregroundColor} 30%, transparent)` }} />
        </div>
        {barcodeAltText && (
          <p className="text-xs text-center px-4 mt-1" style={{ color: foregroundColor }}>
            {barcodeAltText}
          </p>
        )}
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
