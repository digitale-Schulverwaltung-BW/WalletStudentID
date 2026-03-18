import { forwardRef, useEffect, useImperativeHandle, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';

import { Input } from '@/components/ui/input';
import type { ThemeConfig } from '@/lib/preview/types';
import { ColorRow } from './ColorRow';
import { ImageUrlRow } from './ImageUrlRow';
import { PositionSection } from './PositionSection';
import {
  DEFAULT_SLOT,
  POSITION_CAPS,
  SEC_AUX_COMBINED_MAX,
  STUDENT_FIELD_OPTIONS,
  type CombinedSlots,
  type FormValues,
  formToThemeConfig,
  themeConfigToForm,
} from './theme-form-utils';
import type { StudentFieldName } from '@/lib/preview/types';

export interface ThemeFormEditorHandle {
  /** Called by parent when switching FROM Form to JSON — returns current ThemeConfig */
  getConfig: () => ThemeConfig;
  /** Called by parent when switching TO Form from JSON — resets form from new config */
  resetFromConfig: (config: ThemeConfig) => void;
}

interface ThemeFormEditorProps {
  config: ThemeConfig;
  onConfigChange: (c: ThemeConfig) => void;
}

export const ThemeFormEditor = forwardRef<ThemeFormEditorHandle, ThemeFormEditorProps>(
  function ThemeFormEditor({ config, onConfigChange }, ref) {
    const { control, getValues, reset, setValue } = useForm<FormValues>({
      defaultValues: {
        header: [],
        primary: [],
        secondary: [],
        auxiliary: [],
        back: [],
        bgColor: '',
        fgColor: '',
        labelColor: '',
        logoUrl: '',
        heroUrl: '',
        thumbUrl: '',
        iconUrl: '',
      },
    });

    const [combinedSlots, setCombinedSlots] = useState<CombinedSlots>({
      header: [],
      primary: [],
      secondary: [],
      auxiliary: [],
      back: [],
    });

    // Color state — initialized from config.colors; managed independently of RHF
    const [bgColor, setBgColor] = useState(config.colors.background);
    const [fgColor, setFgColor] = useState(config.colors.foreground);
    const [labelColor, setLabelColor] = useState(config.colors.label);

    // Image state — initialized from config.images; managed independently of RHF
    const [logoUrl, setLogoUrl] = useState(config.images?.logo ?? '');
    const [heroUrl, setHeroUrl] = useState(config.images?.hero ?? '');
    const [thumbUrl, setThumbUrl] = useState(config.images?.thumbnail ?? '');
    const [iconUrl, setIconUrl] = useState(config.images?.icon ?? '');

    // Apple-only fields
    const [appleLogoTextField, setAppleLogoTextField] = useState<StudentFieldName | ''>(config.apple_logo_text?.field ?? '');
    const [appleLogoTextLabel, setAppleLogoTextLabel] = useState(config.apple_logo_text?.label ?? '');

    // Per-position field arrays
    const { fields: headerFields, append: appendHeader, remove: removeHeader } = useFieldArray({ control, name: 'header' });
    const { fields: primaryFields, append: appendPrimary, remove: removePrimary } = useFieldArray({ control, name: 'primary' });
    const { fields: secondaryFields, append: appendSecondary, remove: removeSecondary } = useFieldArray({ control, name: 'secondary' });
    const { fields: auxiliaryFields, append: appendAuxiliary, remove: removeAuxiliary } = useFieldArray({ control, name: 'auxiliary' });
    const { fields: backFields, append: appendBack, remove: removeBack } = useFieldArray({ control, name: 'back' });

    // Seed form from config once on mount (seed-once pattern)
    useEffect(() => {
      const { formValues, combinedSlots: cs } = themeConfigToForm(config);
      reset(formValues);
      setCombinedSlots(cs);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []); // intentionally empty deps — seed once at mount only

    // Combined sec+aux disable logic
    const secAuxTotal = secondaryFields.length + auxiliaryFields.length;
    const disableAddSecondary =
      secondaryFields.length >= POSITION_CAPS.secondary || secAuxTotal >= SEC_AUX_COMBINED_MAX;
    const disableAddAuxiliary =
      auxiliaryFields.length >= POSITION_CAPS.auxiliary || secAuxTotal >= SEC_AUX_COMBINED_MAX;

    // Helper: build a current ThemeConfig from form state + color/image/text state
    function buildCurrentConfig(): ThemeConfig {
      return formToThemeConfig(getValues(), combinedSlots, {
        ...config,
        colors: { background: bgColor, foreground: fgColor, label: labelColor },
        images: {
          ...(logoUrl ? { logo: logoUrl } : {}),
          ...(heroUrl ? { hero: heroUrl } : {}),
          ...(thumbUrl ? { thumbnail: thumbUrl } : {}),
          ...(iconUrl ? { icon: iconUrl } : {}),
        },
        apple_logo_text: appleLogoTextField ? { field: appleLogoTextField, ...(appleLogoTextLabel ? { label: appleLogoTextLabel } : {}) } : undefined,
      });
    }

    // Live preview — fired on any RHF field change via form onChange
    function handleFormChange() {
      onConfigChange(buildCurrentConfig());
    }

    // Imperative handle for tab-switch integration (Plan 03)
    useImperativeHandle(ref, () => ({
      getConfig: () => buildCurrentConfig(),
      resetFromConfig: (newConfig: ThemeConfig) => {
        const { formValues, combinedSlots: cs } = themeConfigToForm(newConfig);
        reset(formValues);
        setCombinedSlots(cs);
        setBgColor(newConfig.colors.background);
        setFgColor(newConfig.colors.foreground);
        setLabelColor(newConfig.colors.label);
        setLogoUrl(newConfig.images?.logo ?? '');
        setHeroUrl(newConfig.images?.hero ?? '');
        setThumbUrl(newConfig.images?.thumbnail ?? '');
        setIconUrl(newConfig.images?.icon ?? '');
        setAppleLogoTextField(newConfig.apple_logo_text?.field ?? '');
        setAppleLogoTextLabel(newConfig.apple_logo_text?.label ?? '');
      },
    }));

    // Color change handlers — update state and notify parent immediately
    function handleBgColorChange(v: string) {
      setBgColor(v);
      setValue('bgColor', v);
      onConfigChange(
        formToThemeConfig(getValues(), combinedSlots, {
          ...config,
          colors: { background: v, foreground: fgColor, label: labelColor },
          images: {
            ...(logoUrl ? { logo: logoUrl } : {}),
            ...(heroUrl ? { hero: heroUrl } : {}),
            ...(thumbUrl ? { thumbnail: thumbUrl } : {}),
            ...(iconUrl ? { icon: iconUrl } : {}),
          },
        }),
      );
    }

    function handleFgColorChange(v: string) {
      setFgColor(v);
      setValue('fgColor', v);
      onConfigChange(
        formToThemeConfig(getValues(), combinedSlots, {
          ...config,
          colors: { background: bgColor, foreground: v, label: labelColor },
          images: {
            ...(logoUrl ? { logo: logoUrl } : {}),
            ...(heroUrl ? { hero: heroUrl } : {}),
            ...(thumbUrl ? { thumbnail: thumbUrl } : {}),
            ...(iconUrl ? { icon: iconUrl } : {}),
          },
        }),
      );
    }

    function handleLabelColorChange(v: string) {
      setLabelColor(v);
      setValue('labelColor', v);
      onConfigChange(
        formToThemeConfig(getValues(), combinedSlots, {
          ...config,
          colors: { background: bgColor, foreground: fgColor, label: v },
          images: {
            ...(logoUrl ? { logo: logoUrl } : {}),
            ...(heroUrl ? { hero: heroUrl } : {}),
            ...(thumbUrl ? { thumbnail: thumbUrl } : {}),
            ...(iconUrl ? { icon: iconUrl } : {}),
          },
        }),
      );
    }

    // Image change handlers
    function makeImageChangeHandler(
      setter: (v: string) => void,
      field: 'logoUrl' | 'heroUrl' | 'thumbUrl' | 'iconUrl',
      buildImages: (v: string) => NonNullable<ThemeConfig['images']>,
    ) {
      return (v: string) => {
        setter(v);
        setValue(field, v);
        onConfigChange(
          formToThemeConfig(getValues(), combinedSlots, {
            ...config,
            colors: { background: bgColor, foreground: fgColor, label: labelColor },
            images: buildImages(v),
          }),
        );
      };
    }

    const handleLogoUrlChange = makeImageChangeHandler(setLogoUrl, 'logoUrl', (v) => ({
      ...(v ? { logo: v } : {}),
      ...(heroUrl ? { hero: heroUrl } : {}),
      ...(thumbUrl ? { thumbnail: thumbUrl } : {}),
      ...(iconUrl ? { icon: iconUrl } : {}),
    }));

    const handleHeroUrlChange = makeImageChangeHandler(setHeroUrl, 'heroUrl', (v) => ({
      ...(logoUrl ? { logo: logoUrl } : {}),
      ...(v ? { hero: v } : {}),
      ...(thumbUrl ? { thumbnail: thumbUrl } : {}),
      ...(iconUrl ? { icon: iconUrl } : {}),
    }));

    const handleThumbUrlChange = makeImageChangeHandler(setThumbUrl, 'thumbUrl', (v) => ({
      ...(logoUrl ? { logo: logoUrl } : {}),
      ...(heroUrl ? { hero: heroUrl } : {}),
      ...(v ? { thumbnail: v } : {}),
      ...(iconUrl ? { icon: iconUrl } : {}),
    }));

    const handleIconUrlChange = makeImageChangeHandler(setIconUrl, 'iconUrl', (v) => ({
      ...(logoUrl ? { logo: logoUrl } : {}),
      ...(heroUrl ? { hero: heroUrl } : {}),
      ...(thumbUrl ? { thumbnail: thumbUrl } : {}),
      ...(v ? { icon: v } : {}),
    }));

    function notifyAppleLogoText(field: StudentFieldName | '', label: string) {
      onConfigChange(
        formToThemeConfig(getValues(), combinedSlots, {
          ...config,
          colors: { background: bgColor, foreground: fgColor, label: labelColor },
          images: {
            ...(logoUrl ? { logo: logoUrl } : {}),
            ...(heroUrl ? { hero: heroUrl } : {}),
            ...(thumbUrl ? { thumbnail: thumbUrl } : {}),
            ...(iconUrl ? { icon: iconUrl } : {}),
          },
          apple_logo_text: field ? { field, ...(label ? { label } : {}) } : undefined,
        }),
      );
    }

    function handleAppleLogoTextFieldChange(field: StudentFieldName | '') {
      setAppleLogoTextField(field);
      notifyAppleLogoText(field, appleLogoTextLabel);
    }

    function handleAppleLogoTextLabelChange(label: string) {
      setAppleLogoTextLabel(label);
      notifyAppleLogoText(appleLogoTextField, label);
    }

    return (
      <div className="space-y-6">
        {/* Field Positions */}
        <section className="space-y-4">
          <h2 className="text-base font-semibold">Field Positions</h2>
          <form onChange={handleFormChange} className="space-y-4">
            <PositionSection
              title="Header"
              positionName="header"
              cap={POSITION_CAPS.header}
              fields={headerFields}
              combinedSlots={combinedSlots.header}
              control={control}
              onAppend={() => { appendHeader({ ...DEFAULT_SLOT }); handleFormChange(); }}
              onRemove={(i) => { removeHeader(i); handleFormChange(); }}
              disableAdd={headerFields.length >= POSITION_CAPS.header}
            />

            <PositionSection
              title="Primary"
              positionName="primary"
              cap={POSITION_CAPS.primary}
              fields={primaryFields}
              combinedSlots={combinedSlots.primary}
              control={control}
              onAppend={() => { appendPrimary({ ...DEFAULT_SLOT }); handleFormChange(); }}
              onRemove={(i) => { removePrimary(i); handleFormChange(); }}
              disableAdd={primaryFields.length >= POSITION_CAPS.primary}
            />

            <PositionSection
              title="Secondary"
              positionName="secondary"
              cap={POSITION_CAPS.secondary}
              fields={secondaryFields}
              combinedSlots={combinedSlots.secondary}
              control={control}
              onAppend={() => { appendSecondary({ ...DEFAULT_SLOT }); handleFormChange(); }}
              onRemove={(i) => { removeSecondary(i); handleFormChange(); }}
              disableAdd={disableAddSecondary}
            />

            <p className="text-xs text-muted-foreground">
              Secondary + Auxiliary combined: {secAuxTotal} / {SEC_AUX_COMBINED_MAX} (Apple limit)
            </p>

            <PositionSection
              title="Auxiliary"
              positionName="auxiliary"
              cap={POSITION_CAPS.auxiliary}
              fields={auxiliaryFields}
              combinedSlots={combinedSlots.auxiliary}
              control={control}
              onAppend={() => { appendAuxiliary({ ...DEFAULT_SLOT }); handleFormChange(); }}
              onRemove={(i) => { removeAuxiliary(i); handleFormChange(); }}
              disableAdd={disableAddAuxiliary}
            />

            <PositionSection
              title="Back"
              positionName="back"
              cap={POSITION_CAPS.back}
              fields={backFields}
              combinedSlots={combinedSlots.back}
              control={control}
              onAppend={() => { appendBack({ ...DEFAULT_SLOT }); handleFormChange(); }}
              onRemove={(i) => { removeBack(i); handleFormChange(); }}
              disableAdd={false}
            />
          </form>
        </section>

        {/* Colors */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold">Colors</h2>
          <ColorRow label="Background" value={bgColor} onChange={handleBgColorChange} />
          <ColorRow label="Foreground" value={fgColor} onChange={handleFgColorChange} badge="Apple only" />
          <ColorRow label="Label" value={labelColor} onChange={handleLabelColorChange} badge="Apple only" />
        </section>

        {/* Images */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold">Images</h2>
          <ImageUrlRow label="Logo" value={logoUrl} onChange={handleLogoUrlChange} />
          <ImageUrlRow label="Hero" value={heroUrl} onChange={handleHeroUrlChange} />
          <ImageUrlRow label="Thumbnail" value={thumbUrl} onChange={handleThumbUrlChange} />
          <ImageUrlRow label="Icon" value={iconUrl} onChange={handleIconUrlChange} />
        </section>

        {/* Apple-only fields */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold">Apple Wallet</h2>
          <div className="flex items-center gap-3">
            <span className="w-24 text-sm font-medium flex flex-col items-start gap-0.5">
              <span>Logo text</span>
              <span className="text-[10px] font-normal text-muted-foreground border rounded px-1 py-px leading-tight">
                Apple only
              </span>
            </span>
            <select
              value={appleLogoTextField}
              onChange={(e) => handleAppleLogoTextFieldChange(e.target.value as StudentFieldName | '')}
              className="flex h-9 rounded-md border px-3 py-1 text-sm shadow-sm focus-visible:outline-none"
            >
              <option value="">— not set —</option>
              {STUDENT_FIELD_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
            <Input
              value={appleLogoTextLabel}
              onChange={(e) => handleAppleLogoTextLabelChange(e.target.value)}
              placeholder="Label (auto)"
              className="flex-1"
            />
          </div>
        </section>
      </div>
    );
  },
);
