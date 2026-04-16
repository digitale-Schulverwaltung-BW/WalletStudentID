import { forwardRef, useEffect, useImperativeHandle, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';

import { Input } from '@/components/ui/input';
import type { ThemeConfig, ApplePassStyle } from '@/lib/preview/types';
import { ColorRow } from './ColorRow';
import { ImageUrlRow } from './ImageUrlRow';
import { PositionSection } from './PositionSection';
import {
  DEFAULT_SLOT,
  STUDENT_FIELD_OPTIONS,
  getPositionCaps,
  getSecAuxCombinedMax,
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
        stripUrl: '',
        iconUrl: '',
        applePassStyle: 'generic',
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
    const [stripUrl, setStripUrl] = useState(config.images?.strip ?? '');
    const [iconUrl, setIconUrl] = useState(config.images?.icon ?? '');

    // @2x image state — initialized from config.images; managed independently of RHF
    const [logo2xUrl,  setLogo2xUrl]  = useState(config.images?.logo_2x       ?? '');
    const [thumb2xUrl, setThumb2xUrl] = useState(config.images?.thumbnail_2x   ?? '');
    const [strip2xUrl, setStrip2xUrl] = useState(config.images?.strip_2x       ?? '');
    const [icon2xUrl,  setIcon2xUrl]  = useState(config.images?.icon_2x        ?? '');

    // Apple pass style state
    const [applePassStyle, setApplePassStyle] = useState<ApplePassStyle>(config.apple_pass_style ?? 'generic');
    const caps = getPositionCaps(applePassStyle);
    const secAuxMax = getSecAuxCombinedMax(applePassStyle);

    // Card title (shared — Google cardTitle + Apple description)
    const [cardTitle, setCardTitle] = useState(config.card_title ?? '');

    // Barcode alt text (shared — Apple altText + Google firstBottomDetail)
    const [barcodeAltText, setBarcodeAltText] = useState(config.barcode_alt_text ?? '');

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

    // Combined sec+aux disable logic (style-aware)
    const secAuxTotal = secondaryFields.length + auxiliaryFields.length;
    const disableAddSecondary =
      secondaryFields.length >= caps.secondary || (secAuxMax !== null && secAuxTotal >= secAuxMax);
    const disableAddAuxiliary =
      auxiliaryFields.length >= caps.auxiliary || (secAuxMax !== null && secAuxTotal >= secAuxMax);

    // Helper: build the current images object from state
    function buildImages(): NonNullable<ThemeConfig['images']> {
      return {
        ...(logoUrl    ? { logo:         logoUrl    } : {}),
        ...(logo2xUrl  ? { logo_2x:      logo2xUrl  } : {}),
        ...(heroUrl    ? { hero:         heroUrl    } : {}),
        ...(thumbUrl   ? { thumbnail:    thumbUrl   } : {}),
        ...(thumb2xUrl ? { thumbnail_2x: thumb2xUrl } : {}),
        ...(stripUrl   ? { strip:        stripUrl   } : {}),
        ...(strip2xUrl ? { strip_2x:     strip2xUrl } : {}),
        ...(iconUrl    ? { icon:         iconUrl    } : {}),
        ...(icon2xUrl  ? { icon_2x:      icon2xUrl  } : {}),
      };
    }

    // Helper: build a current ThemeConfig from form state + color/image/text state
    function buildCurrentConfig(): ThemeConfig {
      return formToThemeConfig(getValues(), combinedSlots, {
        ...config,
        apple_pass_style: applePassStyle,
        card_title: cardTitle || undefined,
        barcode_alt_text: barcodeAltText || undefined,
        colors: { background: bgColor, foreground: fgColor, label: labelColor },
        images: buildImages(),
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
        setLogo2xUrl(newConfig.images?.logo_2x ?? '');
        setHeroUrl(newConfig.images?.hero ?? '');
        setThumbUrl(newConfig.images?.thumbnail ?? '');
        setThumb2xUrl(newConfig.images?.thumbnail_2x ?? '');
        setStripUrl(newConfig.images?.strip ?? '');
        setStrip2xUrl(newConfig.images?.strip_2x ?? '');
        setIconUrl(newConfig.images?.icon ?? '');
        setIcon2xUrl(newConfig.images?.icon_2x ?? '');
        setApplePassStyle(newConfig.apple_pass_style ?? 'generic');
        setCardTitle(newConfig.card_title ?? '');
        setBarcodeAltText(newConfig.barcode_alt_text ?? '');
        setAppleLogoTextField(newConfig.apple_logo_text?.field ?? '');
        setAppleLogoTextLabel(newConfig.apple_logo_text?.label ?? '');
      },
    }));

    // Shared helper: notify parent with current config after a state change
    function notifyConfigChange(overrides: Partial<ThemeConfig> = {}) {
      onConfigChange(
        formToThemeConfig(getValues(), combinedSlots, {
          ...config,
          apple_pass_style: applePassStyle,
          card_title: cardTitle || undefined,
          barcode_alt_text: barcodeAltText || undefined,
          colors: { background: bgColor, foreground: fgColor, label: labelColor },
          images: buildImages(),
          apple_logo_text: appleLogoTextField ? { field: appleLogoTextField, ...(appleLogoTextLabel ? { label: appleLogoTextLabel } : {}) } : undefined,
          ...overrides,
        }),
      );
    }

    // Card title handler
    function handleCardTitleChange(value: string) {
      setCardTitle(value);
      notifyConfigChange({ card_title: value || undefined });
    }

    // Barcode alt text handler
    function handleBarcodeAltTextChange(value: string) {
      setBarcodeAltText(value);
      notifyConfigChange({ barcode_alt_text: value || undefined });
    }

    // Color change handlers
    function handleBgColorChange(v: string) {
      setBgColor(v);
      setValue('bgColor', v);
      notifyConfigChange({ colors: { background: v, foreground: fgColor, label: labelColor } });
    }

    function handleFgColorChange(v: string) {
      setFgColor(v);
      setValue('fgColor', v);
      notifyConfigChange({ colors: { background: bgColor, foreground: v, label: labelColor } });
    }

    function handleLabelColorChange(v: string) {
      setLabelColor(v);
      setValue('labelColor', v);
      notifyConfigChange({ colors: { background: bgColor, foreground: fgColor, label: v } });
    }

    // Image change handlers
    function makeImageChangeHandler(
      setter: (v: string) => void,
      field: 'logoUrl' | 'heroUrl' | 'thumbUrl' | 'stripUrl' | 'iconUrl',
    ) {
      return (v: string) => {
        setter(v);
        setValue(field, v);
        handleFormChange();
      };
    }

    const handleLogoUrlChange = makeImageChangeHandler(setLogoUrl, 'logoUrl');
    const handleHeroUrlChange = makeImageChangeHandler(setHeroUrl, 'heroUrl');
    const handleThumbUrlChange = makeImageChangeHandler(setThumbUrl, 'thumbUrl');
    const handleStripUrlChange = makeImageChangeHandler(setStripUrl, 'stripUrl');
    const handleIconUrlChange = makeImageChangeHandler(setIconUrl, 'iconUrl');

    const handleLogo2xUrlChange  = (v: string) => { setLogo2xUrl(v);  handleFormChange(); };
    const handleThumb2xUrlChange = (v: string) => { setThumb2xUrl(v); handleFormChange(); };
    const handleStrip2xUrlChange = (v: string) => { setStrip2xUrl(v); handleFormChange(); };
    const handleIcon2xUrlChange  = (v: string) => { setIcon2xUrl(v);  handleFormChange(); };

    // Apple pass style handler
    function handleApplePassStyleChange(style: ApplePassStyle) {
      setApplePassStyle(style);
      setValue('applePassStyle', style);
      handleFormChange();
    }

    function handleAppleLogoTextFieldChange(field: StudentFieldName | '') {
      setAppleLogoTextField(field);
      notifyConfigChange({ apple_logo_text: field ? { field, ...(appleLogoTextLabel ? { label: appleLogoTextLabel } : {}) } : undefined });
    }

    function handleAppleLogoTextLabelChange(label: string) {
      setAppleLogoTextLabel(label);
      notifyConfigChange({ apple_logo_text: appleLogoTextField ? { field: appleLogoTextField, ...(label ? { label } : {}) } : undefined });
    }

    return (
      <div className="space-y-6">
        {/* Layout — shared field positions */}
        <section className="space-y-4">
          <h2 className="text-base font-semibold">Layout</h2>
          <form onChange={handleFormChange} className="space-y-4">
            <PositionSection
              title="Header"
              positionName="header"
              cap={caps.header}
              fields={headerFields}
              combinedSlots={combinedSlots.header}
              control={control}
              onAppend={() => { appendHeader({ ...DEFAULT_SLOT }); handleFormChange(); }}
              onRemove={(i) => { removeHeader(i); handleFormChange(); }}
              disableAdd={headerFields.length >= caps.header}
            />

            <PositionSection
              title="Primary"
              positionName="primary"
              cap={caps.primary}
              fields={primaryFields}
              combinedSlots={combinedSlots.primary}
              control={control}
              onAppend={() => { appendPrimary({ ...DEFAULT_SLOT }); handleFormChange(); }}
              onRemove={(i) => { removePrimary(i); handleFormChange(); }}
              disableAdd={primaryFields.length >= caps.primary}
            />

            <PositionSection
              title="Secondary"
              positionName="secondary"
              cap={caps.secondary}
              fields={secondaryFields}
              combinedSlots={combinedSlots.secondary}
              control={control}
              onAppend={() => { appendSecondary({ ...DEFAULT_SLOT }); handleFormChange(); }}
              onRemove={(i) => { removeSecondary(i); handleFormChange(); }}
              disableAdd={disableAddSecondary}
            />

            {secAuxMax !== null && (
              <p className="text-xs text-muted-foreground">
                Secondary + Auxiliary combined: {secAuxTotal} / {secAuxMax} (Apple limit)
              </p>
            )}

            <PositionSection
              title="Auxiliary"
              positionName="auxiliary"
              cap={caps.auxiliary}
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
              cap={caps.back}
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
        </section>

        {/* Barcode */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold">Barcode</h2>
          <div className="flex items-center gap-3">
            <span className="w-24 text-sm font-medium shrink-0">Alt Text</span>
            <Input
              value={barcodeAltText}
              onChange={(e) => handleBarcodeAltTextChange(e.target.value)}
              placeholder="e.g. {{first_name}} {{last_name}} — {{student_shortcode}}"
              className="flex-1"
            />
          </div>
          <p className="text-xs text-muted-foreground ml-[calc(6rem+0.75rem)]">
            Shown below the QR code on both platforms. Use {'{{field_name}}'} for dynamic values:
            {' '}first_name, last_name, student_shortcode, short_id, birthdate, valid_from, valid_until,
            {' '}valid_from_short, valid_until_short, school_name.
          </p>
        </section>

        {/* Apple Wallet */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold">Apple Wallet</h2>

          {/* Pass Style */}
          <div className="flex items-center gap-3">
            <span className="w-24 text-sm font-medium">Pass Style</span>
            <select
              value={applePassStyle}
              onChange={(e) => handleApplePassStyleChange(e.target.value as ApplePassStyle)}
              className="flex h-9 rounded-lg border border-border bg-card px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:border-primary/50"
            >
              <option value="generic">Generic</option>
              <option value="storeCard">Store Card</option>
            </select>
          </div>

          {/* Apple-only colors */}
          <ColorRow label="Foreground" value={fgColor} onChange={handleFgColorChange} />
          <ColorRow label="Label" value={labelColor} onChange={handleLabelColorChange} />

          {/* Logo text */}
          <div className="flex items-center gap-3">
            <span className="w-24 text-sm font-medium">Logo text</span>
            <select
              value={appleLogoTextField}
              onChange={(e) => handleAppleLogoTextFieldChange(e.target.value as StudentFieldName | '')}
              className="flex h-9 rounded-lg border border-border bg-card px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:border-primary/50"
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

          {/* Apple images: Logo, Thumbnail/Strip, Icon */}
          <ImageUrlRow label="Logo"         hint="160×50 px"  value={logoUrl}    onChange={handleLogoUrlChange} />
          <ImageUrlRow label="Logo @2x"     hint="320×100 px" value={logo2xUrl}  onChange={handleLogo2xUrlChange} />
          {applePassStyle === 'generic' ? (
            <>
              <ImageUrlRow label="Thumbnail"     hint="90×90 px"   value={thumbUrl}   onChange={handleThumbUrlChange} />
              <ImageUrlRow label="Thumbnail @2x" hint="180×180 px" value={thumb2xUrl} onChange={handleThumb2xUrlChange} />
            </>
          ) : (
            <>
              <ImageUrlRow label="Strip"     hint="375×144 px" value={stripUrl}   onChange={handleStripUrlChange} />
              <ImageUrlRow label="Strip @2x" hint="750×288 px" value={strip2xUrl} onChange={handleStrip2xUrlChange} />
            </>
          )}
          <ImageUrlRow label="Icon"     hint="58×58 px"   value={iconUrl}   onChange={handleIconUrlChange} />
          <ImageUrlRow label="Icon @2x" hint="116×116 px" value={icon2xUrl} onChange={handleIcon2xUrlChange} />
        </section>

        {/* Google Wallet */}
        <section className="space-y-3">
          <h2 className="text-base font-semibold">Google Wallet</h2>
          <div className="flex items-center gap-3">
            <span className="w-24 text-sm font-medium">Card Title</span>
            <Input
              value={cardTitle}
              onChange={(e) => handleCardTitleChange(e.target.value)}
              placeholder="Student ID"
              className="flex-1"
            />
          </div>
          <ImageUrlRow label="Hero" hint="1032×336 px" value={heroUrl} onChange={handleHeroUrlChange} />
        </section>
      </div>
    );
  },
);
