import { forwardRef, useEffect, useImperativeHandle, useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';

import { Input } from '@/components/ui/input';
import type { ThemeConfig, ApplePassStyle } from '@/lib/preview/types';
import { ColorRow } from './ColorRow';
import { ImageUrlRow } from './ImageUrlRow';
import { PositionSection } from './PositionSection';
import { GoogleFormEditor } from './GoogleFormEditor';
import {
  DEFAULT_SLOT,
  STUDENT_FIELD_OPTIONS,
  getPositionCaps,
  getSecAuxCombinedMax,
  type CombinedSlots,
  type FormValues,
  type SlotValue,
  formToThemeConfig,
  themeConfigToForm,
  googlePositionsToForm,
  googleFormToPositions,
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
  onLayoutTabChange?: (tab: 'apple' | 'google') => void;
}

type LayoutTab = 'apple' | 'google';

export const ThemeFormEditor = forwardRef<ThemeFormEditorHandle, ThemeFormEditorProps>(
  function ThemeFormEditor({ config, onConfigChange, onLayoutTabChange }, ref) {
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

    const [combinedSlots, setCombinedSlots] = useState<CombinedSlots>(
      () => themeConfigToForm(config).combinedSlots,
    );

    // Active layout sub-tab
    const [layoutTab, setLayoutTab] = useState<LayoutTab>('apple');

    // Color state
    const [bgColor, setBgColor] = useState(config.colors.background);
    const [fgColor, setFgColor] = useState(config.colors.foreground);
    const [labelColor, setLabelColor] = useState(config.colors.label);

    // Image state
    const [logoUrl, setLogoUrl] = useState(config.images?.logo ?? '');
    const [heroUrl, setHeroUrl] = useState(config.images?.hero ?? '');
    const [thumbUrl, setThumbUrl] = useState(config.images?.thumbnail ?? '');
    const [stripUrl, setStripUrl] = useState(config.images?.strip ?? '');
    const [iconUrl, setIconUrl] = useState(config.images?.icon ?? '');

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

    // Google positions state
    const initGp = googlePositionsToForm(config.google_positions);
    const [gHeader,    setGHeader]    = useState<SlotValue | null>(initGp.gHeader);
    const [gSubheader, setGSubheader] = useState<SlotValue | null>(initGp.gSubheader);
    const [gRows,      setGRows]      = useState<SlotValue[][]>(initGp.gRows);
    const [gDetails,   setGDetails]   = useState<SlotValue[]>(initGp.gDetails);

    // Per-position field arrays
    const { fields: headerFields,    append: appendHeader,    remove: removeHeader    } = useFieldArray({ control, name: 'header' });
    const { fields: primaryFields,   append: appendPrimary,   remove: removePrimary   } = useFieldArray({ control, name: 'primary' });
    const { fields: secondaryFields, append: appendSecondary, remove: removeSecondary } = useFieldArray({ control, name: 'secondary' });
    const { fields: auxiliaryFields, append: appendAuxiliary, remove: removeAuxiliary } = useFieldArray({ control, name: 'auxiliary' });
    const { fields: backFields,      append: appendBack,      remove: removeBack      } = useFieldArray({ control, name: 'back' });

    // Seed form from config once on mount
    useEffect(() => {
      const { formValues, combinedSlots: cs } = themeConfigToForm(config);
      reset(formValues);
      setCombinedSlots(cs);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const secAuxTotal = secondaryFields.length + auxiliaryFields.length;
    const disableAddSecondary =
      secondaryFields.length >= caps.secondary || (secAuxMax !== null && secAuxTotal >= secAuxMax);
    const disableAddAuxiliary =
      auxiliaryFields.length >= caps.auxiliary || (secAuxMax !== null && secAuxTotal >= secAuxMax);

    // Build a ThemeConfig from current form state
    function buildCurrentConfig(overrides: Partial<ThemeConfig> = {}): ThemeConfig {
      const base = formToThemeConfig(getValues(), combinedSlots, {
        ...config,
        apple_pass_style: applePassStyle,
        card_title: cardTitle || undefined,
        barcode_alt_text: barcodeAltText || undefined,
        colors: { background: bgColor, foreground: fgColor, label: labelColor },
        apple_logo_text: appleLogoTextField
          ? { field: appleLogoTextField, ...(appleLogoTextLabel ? { label: appleLogoTextLabel } : {}) }
          : undefined,
      });
      const googlePositions = googleFormToPositions(gHeader, gSubheader, gRows, gDetails);
      return {
        ...base,
        ...(googlePositions !== undefined ? { google_positions: googlePositions } : { google_positions: undefined }),
        ...overrides,
      };
    }

    function handleFormChange() {
      onConfigChange(buildCurrentConfig());
    }

    function notifyConfigChange(overrides: Partial<ThemeConfig> = {}) {
      onConfigChange(buildCurrentConfig(overrides));
    }

    // Imperative handle for tab-switch integration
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
        setStripUrl(newConfig.images?.strip ?? '');
        setIconUrl(newConfig.images?.icon ?? '');
        setApplePassStyle(newConfig.apple_pass_style ?? 'generic');
        setCardTitle(newConfig.card_title ?? '');
        setBarcodeAltText(newConfig.barcode_alt_text ?? '');
        setAppleLogoTextField(newConfig.apple_logo_text?.field ?? '');
        setAppleLogoTextLabel(newConfig.apple_logo_text?.label ?? '');
        const gp = googlePositionsToForm(newConfig.google_positions);
        setGHeader(gp.gHeader);
        setGSubheader(gp.gSubheader);
        setGRows(gp.gRows);
        setGDetails(gp.gDetails);
      },
    }));

    // ── Handlers ──────────────────────────────────────────────────────────────

    function handleCardTitleChange(value: string) {
      setCardTitle(value);
      notifyConfigChange({ card_title: value || undefined });
    }

    function handleBarcodeAltTextChange(value: string) {
      setBarcodeAltText(value);
      notifyConfigChange({ barcode_alt_text: value || undefined });
    }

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

    const handleLogoUrlChange  = makeImageChangeHandler(setLogoUrl,  'logoUrl');
    const handleHeroUrlChange  = makeImageChangeHandler(setHeroUrl,  'heroUrl');
    const handleThumbUrlChange = makeImageChangeHandler(setThumbUrl, 'thumbUrl');
    const handleStripUrlChange = makeImageChangeHandler(setStripUrl, 'stripUrl');
    const handleIconUrlChange  = makeImageChangeHandler(setIconUrl,  'iconUrl');

    function handleApplePassStyleChange(style: ApplePassStyle) {
      setApplePassStyle(style);
      setValue('applePassStyle', style);
      handleFormChange();
    }

    function handleAppleLogoTextFieldChange(field: StudentFieldName | '') {
      setAppleLogoTextField(field);
      notifyConfigChange({
        apple_logo_text: field
          ? { field, ...(appleLogoTextLabel ? { label: appleLogoTextLabel } : {}) }
          : undefined,
      });
    }

    function handleAppleLogoTextLabelChange(label: string) {
      setAppleLogoTextLabel(label);
      notifyConfigChange({
        apple_logo_text: appleLogoTextField
          ? { field: appleLogoTextField, ...(label ? { label } : {}) }
          : undefined,
      });
    }

    // Google position change handlers — rebuild and notify
    function handleGHeaderChange(s: SlotValue | null) {
      setGHeader(s);
      const gp = googleFormToPositions(s, gSubheader, gRows, gDetails);
      notifyConfigChange({ google_positions: gp });
    }
    function handleGSubheaderChange(s: SlotValue | null) {
      setGSubheader(s);
      const gp = googleFormToPositions(gHeader, s, gRows, gDetails);
      notifyConfigChange({ google_positions: gp });
    }
    function handleGRowsChange(rows: SlotValue[][]) {
      setGRows(rows);
      const gp = googleFormToPositions(gHeader, gSubheader, rows, gDetails);
      notifyConfigChange({ google_positions: gp });
    }
    function handleGDetailsChange(details: SlotValue[]) {
      setGDetails(details);
      const gp = googleFormToPositions(gHeader, gSubheader, gRows, details);
      notifyConfigChange({ google_positions: gp });
    }

    // ── Tab switch ───────────────────────────────────────────────────────────

    const tabClass = (tab: LayoutTab) =>
      `px-4 py-1.5 text-sm font-medium rounded-md transition-colors ${
        layoutTab === tab
          ? 'bg-primary text-primary-foreground'
          : 'text-muted-foreground hover:text-foreground hover:bg-muted'
      }`;

    // ── Render ───────────────────────────────────────────────────────────────

    return (
      <div className="space-y-6">
        {/* Platform sub-tabs */}
        <div className="flex gap-1 p-1 bg-muted rounded-lg w-fit">
          <button type="button" className={tabClass('apple')} onClick={() => { setLayoutTab('apple'); onLayoutTabChange?.('apple'); }}>
            Apple Wallet
          </button>
          <button type="button" className={tabClass('google')} onClick={() => { setLayoutTab('google'); onLayoutTabChange?.('google'); }}>
            Google Wallet
          </button>
        </div>

        {/* ── Apple tab ─────────────────────────────────────────────────── */}
        {layoutTab === 'apple' && (
          <>
            {/* Apple Layout */}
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

                {applePassStyle !== 'storeCard' && (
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
                )}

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

            {/* Colors (background shared; fg+label Apple-only) */}
            <section className="space-y-3">
              <h2 className="text-base font-semibold">Colors</h2>
              <ColorRow label="Background" value={bgColor}    onChange={handleBgColorChange} />
              <ColorRow label="Foreground" value={fgColor}    onChange={handleFgColorChange} />
              <ColorRow label="Label"      value={labelColor} onChange={handleLabelColorChange} />
            </section>

            {/* Barcode (shared) */}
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

            {/* Apple Wallet settings */}
            <section className="space-y-3">
              <h2 className="text-base font-semibold">Apple Wallet</h2>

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

              <div className="flex items-center gap-3">
                <span className="w-24 text-sm font-medium">Logo text</span>
                <select
                  value={appleLogoTextField}
                  onChange={(e) => handleAppleLogoTextFieldChange(e.target.value as StudentFieldName | '')}
                  className="flex h-9 rounded-lg border border-border bg-card px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 focus-visible:border-primary/50"
                >
                  <option value="">— not set —</option>
                  {STUDENT_FIELD_OPTIONS.filter(o => o.value !== '__text__').map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
                {appleLogoTextField && (
                  <Input
                    value={appleLogoTextLabel}
                    onChange={(e) => handleAppleLogoTextLabelChange(e.target.value)}
                    placeholder="Label (optional)"
                    className="flex-1"
                  />
                )}
              </div>
              <p className="text-xs text-muted-foreground ml-[calc(6rem+0.75rem)]">
                Shown next to the logo as plain text — Apple Wallet does not support a label here.
              </p>

              <ImageUrlRow label="Logo"  hint="480×150 px (@3x source)"  value={logoUrl}  onChange={handleLogoUrlChange} />
              {applePassStyle === 'generic' ? (
                <ImageUrlRow label="Thumbnail" hint="270×270 px (@3x source)" value={thumbUrl} onChange={handleThumbUrlChange} />
              ) : (
                <ImageUrlRow label="Strip" hint="1125×432 px (@3x source)" value={stripUrl} onChange={handleStripUrlChange} />
              )}
              <ImageUrlRow label="Icon" hint="174×174 px (@3x source)" value={iconUrl} onChange={handleIconUrlChange} />
            </section>
          </>
        )}

        {/* ── Google tab ────────────────────────────────────────────────── */}
        {layoutTab === 'google' && (
          <>
            {/* Card Title (affects Google cardTitle + Apple description) */}
            <section className="space-y-3">
              <h2 className="text-base font-semibold">Card Title</h2>
              <div className="flex items-center gap-3">
                <span className="w-24 text-sm font-medium shrink-0">Title</span>
                <Input
                  value={cardTitle}
                  onChange={(e) => handleCardTitleChange(e.target.value)}
                  placeholder="Student ID"
                  className="flex-1"
                />
              </div>
            </section>

            {/* Google Layout */}
            <section className="space-y-4">
              <h2 className="text-base font-semibold">Layout</h2>
              <GoogleFormEditor
                gHeader={gHeader}
                gSubheader={gSubheader}
                gRows={gRows}
                gDetails={gDetails}
                onGHeaderChange={handleGHeaderChange}
                onGSubheaderChange={handleGSubheaderChange}
                onGRowsChange={handleGRowsChange}
                onGDetailsChange={handleGDetailsChange}
              />
            </section>

            {/* Colors (shared) */}
            <section className="space-y-3">
              <h2 className="text-base font-semibold">Colors</h2>
              <ColorRow label="Background" value={bgColor} onChange={handleBgColorChange} />
              <ColorRow label="Foreground" value={fgColor} onChange={handleFgColorChange} />
            </section>

            {/* Barcode (shared) */}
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
            </section>

            {/* Google images */}
            <section className="space-y-3">
              <h2 className="text-base font-semibold">Images</h2>
              <ImageUrlRow label="Icon"  hint="Square logo (max 660×660 px)" value={iconUrl}  onChange={handleIconUrlChange} />
              <ImageUrlRow label="Hero"  hint="1032×336 px"                  value={heroUrl}  onChange={handleHeroUrlChange} />
            </section>
          </>
        )}
      </div>
    );
  },
);
