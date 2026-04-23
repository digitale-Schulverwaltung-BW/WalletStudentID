import { QrCode } from 'lucide-react';
import type { GooglePassPreview, ThemeConfig } from '@/lib/preview/types';
import { ImageSlot } from './ImageSlot';
import { shouldUseDarkText } from './color-utils';

interface GooglePassCardProps {
  preview: GooglePassPreview;
  images?: ThemeConfig['images'];
}

export function GooglePassCard({ preview, images }: GooglePassCardProps) {
  const { cardTitle, header, subheader, rows, textModulesData, hexBackgroundColor, hexFontColor, barcodeAltText } = preview;

  const dark = shouldUseDarkText(hexBackgroundColor);
  // hexFontColor (from theme foreground) takes priority over auto-contrast
  const textColor   = hexFontColor ?? (dark ? '#1f1f1f' : '#ffffff');
  const mutedColor  = hexFontColor ? hexFontColor + '99' : (dark ? 'rgba(31,31,31,0.6)' : 'rgba(255,255,255,0.6)');
  const subtleColor = hexFontColor ? hexFontColor + 'cc' : (dark ? 'rgba(31,31,31,0.8)' : 'rgba(255,255,255,0.8)');
  const borderColor = hexFontColor ? hexFontColor + '1a' : (dark ? 'rgba(31,31,31,0.1)' : 'rgba(255,255,255,0.1)');

  return (
    <div className="w-[320px] space-y-0">
      {/* ── Colored card ────────────────────────────────────────────── */}
      <div
        className="rounded-t-[12px] shadow-xl overflow-hidden"
        style={{ backgroundColor: hexBackgroundColor }}
      >
        {/* Header strip (~56px) */}
        <div className="flex items-center px-3 gap-3" style={{ minHeight: '56px' }}>
          <ImageSlot
            url={images?.icon}
            label="Icon"
            className="w-[48px] h-[48px] rounded-full object-cover flex-shrink-0"
            placeholderColor={textColor}
          />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold truncate" style={{ color: textColor }}>
              {cardTitle.defaultValue.value}
            </p>
            {/* Google Wallet renders subheader above header (small context above large name) */}
            {subheader && (
              <p className="text-xs truncate" style={{ color: subtleColor }}>
                {subheader.defaultValue.value}
              </p>
            )}
            {header && (
              <p className="text-sm font-bold truncate" style={{ color: textColor }}>
                {header.defaultValue.value}
              </p>
            )}
          </div>
        </div>

        {/* Card-face rows (google_positions.rows) */}
        {rows && rows.length > 0 && (
          <div style={{ borderTop: `1px solid ${borderColor}` }}>
            {rows.map((row, rowIdx) => (
              <div
                key={rowIdx}
                className="flex px-4 py-2 gap-4"
                style={rowIdx < rows.length - 1 ? { borderBottom: `1px solid ${borderColor}` } : undefined}
              >
                {row.map((field, colIdx) => (
                  <div key={colIdx} className="flex-1 min-w-0">
                    <p className="text-[10px] uppercase tracking-wide truncate" style={{ color: mutedColor }}>
                      {field.header}
                    </p>
                    <p className="text-sm mt-0.5 truncate" style={{ color: textColor }}>
                      {field.body}
                    </p>
                  </div>
                ))}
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

        {/* Hero image band — Google Wallet renders this below the barcode zone */}
        {typeof images?.hero === 'string' && (
          <ImageSlot
            url={images.hero}
            label="Hero Image"
            className="w-full h-[104px] object-cover"
            placeholderColor={textColor}
          />
        )}
      </div>

      {/* ── Details panel (white, below the card) ───────────────────── */}
      {textModulesData && textModulesData.length > 0 && (
        <div className="rounded-b-[12px] shadow-xl overflow-hidden bg-white border border-t-0 border-border">
          {textModulesData.map((mod, idx) => (
            <div
              key={mod.id}
              className="px-4 py-2"
              style={idx < textModulesData.length - 1 ? { borderBottom: '1px solid rgba(0,0,0,0.08)' } : undefined}
            >
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{mod.header}</p>
              <p className="text-sm mt-0.5 text-foreground">{mod.body}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
