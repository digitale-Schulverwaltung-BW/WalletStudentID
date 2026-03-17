import { QrCode } from 'lucide-react';
import type { GooglePassPreview, ThemeConfig } from '@/lib/preview/types';
import { ImageSlot } from './ImageSlot';

interface GooglePassCardProps {
  preview: GooglePassPreview;
  images?: ThemeConfig['images'];
}

export function GooglePassCard({ preview, images }: GooglePassCardProps) {
  const { cardTitle, header, subheader, textModulesData, hexBackgroundColor } = preview;

  return (
    <div className="w-[320px] rounded-[12px] shadow-xl overflow-hidden bg-white">
      {/* Header strip band (~56px) */}
      <div
        className="flex items-center px-3 gap-3"
        style={{ backgroundColor: hexBackgroundColor, minHeight: '56px' }}
      >
        {/* Logo — circular */}
        <ImageSlot
          url={images?.icon}
          label="Icon"
          className="w-[48px] h-[48px] rounded-full object-cover flex-shrink-0"
        />
        {/* Title + header/subheader */}
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-white truncate">
            {cardTitle.defaultValue.value}
          </p>
          {header && (
            <p className="text-sm font-bold text-white truncate">
              {header.defaultValue.value}
            </p>
          )}
          {subheader && (
            <p className="text-xs text-white/80 truncate">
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
        />
      )}

      {/* Text module rows */}
      {textModulesData && textModulesData.length > 0 && (
        <div>
          {textModulesData.map((mod, idx) => (
            <div
              key={mod.id}
              className={`px-4 py-2 ${idx < textModulesData.length - 1 ? 'border-b border-gray-100' : ''}`}
            >
              <p className="text-[10px] uppercase tracking-wide text-gray-500">{mod.header}</p>
              <p className="text-sm text-gray-900 mt-0.5">{mod.body}</p>
            </div>
          ))}
        </div>
      )}

      {/* QR placeholder zone */}
      <div className="flex items-center justify-center py-4">
        <div className="flex items-center justify-center w-[100px] h-[100px] border-2 border-gray-200 rounded-lg">
          <QrCode className="w-12 h-12 text-gray-300" />
        </div>
      </div>
    </div>
  );
}
