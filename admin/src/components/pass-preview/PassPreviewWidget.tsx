import { useEffect, useState } from 'react';
import type { ThemeConfig, StudentFieldName } from '@/lib/preview/types';
import { renderApplePreview } from '@/lib/preview/apple.renderer';
import { renderGooglePreview } from '@/lib/preview/google.renderer';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { ApplePassCard } from './ApplePassCard';
import { AppleBackCard } from './AppleBackCard';
import { GooglePassCard } from './GooglePassCard';

interface PassPreviewWidgetProps {
  config: ThemeConfig;
  studentData?: Partial<Record<StudentFieldName, string>>;
  /** When provided, controls the active platform tab from the outside. */
  platform?: 'apple' | 'google';
  onPlatformChange?: (p: 'apple' | 'google') => void;
}

export function PassPreviewWidget({ config, studentData, platform, onPlatformChange }: PassPreviewWidgetProps) {
  const [activePlatform, setActivePlatform] = useState<'apple' | 'google'>(platform ?? 'apple');
  const [face, setFace] = useState<'front' | 'back'>('front');

  // Sync internal state when the controlled prop changes
  useEffect(() => {
    if (platform !== undefined) setActivePlatform(platform);
  }, [platform]);

  // Call renderers synchronously in render body — pure functions, no side effects
  const applePreview = renderApplePreview(config, studentData);
  const googlePreview = renderGooglePreview(config, studentData);

  const appleFields = applePreview.passStyle === 'storeCard'
    ? applePreview.storeCard
    : applePreview.generic;
  const hasBackFields = (appleFields?.backFields?.length ?? 0) > 0;

  function handleTabChange(value: string) {
    const p = value as 'apple' | 'google';
    if (p === 'google') setFace('front');
    setActivePlatform(p);
    onPlatformChange?.(p);
  }

  return (
    <div className="flex flex-col items-center gap-4 p-6 bg-neutral-800 rounded-xl min-h-[500px]">
      <Tabs
        value={activePlatform}
        className="w-full flex flex-col items-center gap-4"
        onValueChange={handleTabChange}
      >
        <TabsList>
          <TabsTrigger value="apple">Apple Wallet</TabsTrigger>
          <TabsTrigger value="google">Google Wallet</TabsTrigger>
        </TabsList>

        <TabsContent value="apple">
          {face === 'front' ? (
            <ApplePassCard
              preview={applePreview}
              images={config.images}
              onFlipToBack={() => setFace('back')}
              hasBackFields={hasBackFields}
            />
          ) : (
            <AppleBackCard
              fields={appleFields?.backFields ?? []}
              onFlipToFront={() => setFace('front')}
            />
          )}
        </TabsContent>

        <TabsContent value="google">
          <GooglePassCard
            preview={googlePreview}
            images={config.images}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
