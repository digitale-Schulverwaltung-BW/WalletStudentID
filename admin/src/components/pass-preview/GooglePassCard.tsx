import { QrCode } from 'lucide-react';
import type { GooglePassPreview, ThemeConfig } from '@/lib/preview/types';
import { ImageSlot } from './ImageSlot';
import { shouldUseDarkText } from './color-utils';

interface GooglePassCardProps {
  preview: GooglePassPreview;
  images?: ThemeConfig['images'];
}

export function GooglePassCard({ preview, images }: GooglePassCardProps) {
  const { cardTitle, header, subheader, textModulesData, hexBackgroundColor, barcodeAltText } = preview;

  const dark = shouldUseDarkText(hexBackgroundColor);
  const textColor = dark ? '#1f1f1f' : '#ffffff';
  const mutedColor = dark ? 'rgba(31,31,31,0.6)' : 'rgba(255,255,255,0.6)';
  const subtleColor = dark ? 'rgba(31,31,31,0.8)' : 'rgba(255,255,255,0.8)';
  const borderColor = dark ? 'rgba(31,31,31,0.1)' : 'rgba(255,255,255,0.1)';

  return (
    <div
      className="w-[320px] rounded-[12px] shadow-xl overflow-hidden"
      style={{ backgroundColor: hexBackgroundColor }}
    >
      {/* Header strip band (~56px) */}
      <div className="flex items-center px-3 gap-3" style={{ minHeight: '56px' }}>
        {/* Logo — circular */}
        <ImageSlot
          url={images?.icon}
          label="Icon"
          className="w-[48px] h-[48px] rounded-full object-cover flex-shrink-0"
          placeholderColor={textColor}
        />
        {/* Title + header/subheader */}
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold truncate" style={{ color: textColor }}>
            {cardTitle.defaultValue.value}
          </p>
          {header && (
            <p className="text-sm font-bold truncate" style={{ color: textColor }}>
              {header.defaultValue.value}
            </p>
          )}
          {subheader && (
            <p className="text-xs truncate" style={{ color: subtleColor }}>
              {subheader.defaultValue.value}
            </p>
          )}
        </div>
      </div>

      {/* Hero image band (~104px) — only when images.hero is defined */}
      {typeof images?.hero === 'string' && (
        <ImageSlot
          url={images.hero}
          label="Hero Image"
          className="w-full h-[104px] object-cover"
          placeholderColor={textColor}
        />
      )}

      {/* Text module rows */}
      {textModulesData && textModulesData.length > 0 && (
        <div>
          {textModulesData.map((mod, idx) => (
            <div
              key={mod.id}
              className="px-4 py-2"
              style={idx < textModulesData.length - 1 ? { borderBottom: `1px solid ${borderColor}` } : undefined}
            >
              <p className="text-[10px] uppercase tracking-wide" style={{ color: mutedColor }}>{mod.header}</p>
              <p className="text-sm mt-0.5" style={{ color: textColor }}>{mod.body}</p>
            </div>
          ))}
        </div>
      )}

      {/* QR placeholder zone */}
      <div className="flex flex-col items-center justify-center py-4 gap-1">
        <div
          className="flex items-center justify-center w-[100px] h-[100px] rounded-lg"
          style={{ border: `2px solid ${borderColor}` }}
        >
          <QrCode className="w-12 h-12" style={{ color: mutedColor }} />
        </div>
        {barcodeAltText && (
          <p className="text-xs text-center px-4 mt-1" style={{ color: subtleColor }}>
            {barcodeAltText}
          </p>
        )}
      </div>
    </div>
  );
}
