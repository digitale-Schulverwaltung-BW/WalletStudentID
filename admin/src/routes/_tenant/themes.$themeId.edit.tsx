import { createFileRoute, useNavigate, useBlocker } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, useEffect } from 'react';
import { toast } from 'sonner';
import { Save, RotateCcw, AlertTriangle } from 'lucide-react';
import type { EditorView } from '@codemirror/view';
import { apiFetch } from '@/lib/api-client';
import { JsonEditor } from '@/components/theme-editor/JsonEditor';
import { ThemeFormEditor, type ThemeFormEditorHandle } from '@/components/theme-editor/ThemeFormEditor';
import { PassPreviewWidget } from '@/components/pass-preview/PassPreviewWidget';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import type { ThemeConfig } from '@/lib/preview/types';

// ── Types ─────────────────────────────────────────────────────────────────────

interface ThemeRecord {
  id: string;
  name: string;
  config: ThemeConfig;
  isDefault: boolean;
  updatedAt: string;
}

// ── Constants ─────────────────────────────────────────────────────────────────

const DEFAULT_THEME_JSON = JSON.stringify(
  {
    card_title: 'Student ID',
    positions: {
      header: [{ field: 'school_name' }],
      primary: [{ field: 'last_name' }],
      secondary: [{ field: 'first_name' }, { field: 'student_shortcode', label: 'ID' }],
    },
    colors: { background: '#1a237e', foreground: '#ffffff', label: '#bbdefb' },
    images: {},
  },
  null,
  2,
);

const DEFAULT_CONFIG: ThemeConfig = {
  positions: { header: [{ field: 'school_name' }], primary: [{ field: 'last_name' }] },
  colors: { background: '#1a237e', foreground: '#ffffff', label: '#bbdefb' },
};

// ── Route ─────────────────────────────────────────────────────────────────────

export const Route = createFileRoute('/_tenant/themes/$themeId/edit')({
  component: ThemeEditorPage,
});

// ── Component ─────────────────────────────────────────────────────────────────

function ThemeEditorPage() {
  const { themeId } = Route.useParams();
  const isNew = themeId === 'new';
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Load existing theme (skip for new)
  const { data, isLoading, error } = useQuery({
    queryKey: ['tenant', 'theme', themeId],
    queryFn: () => apiFetch<{ theme: ThemeRecord }>(`/admin/api/themes/${themeId}`),
    enabled: !isNew,
  });

  const initialJson = isNew
    ? DEFAULT_THEME_JSON
    : JSON.stringify(data?.theme.config ?? {}, null, 2);

  const initialName = isNew ? 'New Theme' : (data?.theme.name ?? '');

  const lastSavedRef = useRef<string>(initialJson);
  const editorViewRef = useRef<EditorView | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formEditorRef = useRef<ThemeFormEditorHandle | null>(null);

  const [themeName, setThemeName] = useState(initialName);
  const [isDirty, _setIsDirty] = useState(false);
  const isDirtyRef = useRef(false);
  const setIsDirty = (v: boolean) => { isDirtyRef.current = v; _setIsDirty(v); };
  const [hasJsonError, setHasJsonError] = useState(false);
  const [lastValidConfig, setLastValidConfig] = useState<ThemeConfig | null>(() => {
    if (isNew) {
      try {
        return JSON.parse(DEFAULT_THEME_JSON) as ThemeConfig;
      } catch { return null; }
    }
    return null;
  });
  const [activeTab, setActiveTab] = useState<'form' | 'json'>('form');
  const [previewPlatform, setPreviewPlatform] = useState<'apple' | 'google'>('apple');
  const [formTabJsonError, setFormTabJsonError] = useState(false);
  // JSON editor seed — key forces a remount with fresh content on each Form→JSON switch
  const [jsonEditorSeed, setJsonEditorSeed] = useState<{ key: number; value: string }>(
    () => ({ key: 0, value: initialJson }),
  );

  // Sync theme name when query data loads (for existing themes)
  useEffect(() => {
    if (data?.theme.name) {
      setThemeName(data.theme.name);
    }
  }, [data?.theme.name]);

  // Seed lastSavedRef and initial preview when data loads
  useEffect(() => {
    if (!isNew && data?.theme.config) {
      const json = JSON.stringify(data.theme.config, null, 2);
      lastSavedRef.current = json;
    }
  }, [isNew, data?.theme.config]);

  // Seed preview from initialJson on mount (for new themes and after data loads)
  useEffect(() => {
    const json = isNew ? DEFAULT_THEME_JSON : JSON.stringify(data?.theme.config ?? {}, null, 2);
    try {
      const parsed = JSON.parse(json) as ThemeConfig;
      if (parsed && typeof parsed === 'object' && 'positions' in parsed && 'colors' in parsed) {
        setLastValidConfig(parsed);
      }
    } catch {
      // ignore
    }
  }, [isNew, data?.theme.config]);

  // ── Handlers ──────────────────────────────────────────────────────────────

  function handleEditorChange(text: string, hasError: boolean) {
    setHasJsonError(hasError);
    setIsDirty(text !== lastSavedRef.current);
    if (!hasError) {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        try {
          const parsed = JSON.parse(text) as ThemeConfig;
          if (parsed && typeof parsed === 'object' && 'positions' in parsed && 'colors' in parsed) {
            setLastValidConfig(parsed);
          }
        } catch {
          // ignore
        }
      }, 300);
    }
  }

  function handleFormConfigChange(config: ThemeConfig) {
    setLastValidConfig(config);
    const currentJson = JSON.stringify(config, null, 2);
    setIsDirty(currentJson !== lastSavedRef.current);
  }

  function handleTabChange(tab: 'form' | 'json') {
    if (tab === 'json' && activeTab === 'form') {
      // Form → JSON: serialize form state and reseed the editor
      const config = formEditorRef.current?.getConfig() ?? (lastValidConfig ?? DEFAULT_CONFIG);
      const json = JSON.stringify(config, null, 2);
      setJsonEditorSeed((s) => ({ key: s.key + 1, value: json }));
      setFormTabJsonError(false);
    }
    if (tab === 'form' && activeTab === 'json') {
      // JSON → Form: parse current editor text, sync preview + reset form
      const text = editorViewRef.current?.state.doc.toString() ?? '{}';
      try {
        const config = JSON.parse(text) as ThemeConfig;
        // Sync lastValidConfig synchronously so ThemeFormEditor mounts with the
        // correct config even if the 300ms debounce hasn't fired yet, or if the
        // form component was unmounted while the JSON tab was active.
        setLastValidConfig(config);
        formEditorRef.current?.resetFromConfig(config);
        setFormTabJsonError(false);
      } catch {
        setFormTabJsonError(true);
        return; // do NOT switch — stay on json tab
      }
    }
    setActiveTab(tab);
  }

  const saveMutation = useMutation({
    mutationFn: (body: { name: string; config: ThemeConfig }) => {
      if (isNew) {
        return apiFetch<{ theme: ThemeRecord }>('/admin/api/themes', {
          method: 'POST',
          body: JSON.stringify({ ...body, isDefault: false }),
        });
      }
      return apiFetch<{ theme: ThemeRecord }>(`/admin/api/themes/${themeId}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      });
    },
    onSuccess: (data) => {
      lastSavedRef.current = JSON.stringify(data.theme.config, null, 2);
      setIsDirty(false);
      toast.success('Theme saved');
      queryClient.invalidateQueries({ queryKey: ['tenant', 'themes'] });
      if (isNew) {
        void navigate({ to: '/themes/$themeId/edit', params: { themeId: data.theme.id } });
      }
    },
    onError: (err: Error) => toast.error(`Save failed: ${err.message}`),
  });

  function handleSave() {
    if (saveMutation.isPending) return;
    let config: ThemeConfig;
    if (activeTab === 'form') {
      config = formEditorRef.current?.getConfig() ?? (lastValidConfig ?? DEFAULT_CONFIG);
    } else {
      if (hasJsonError) return;
      const currentText = editorViewRef.current?.state.doc.toString() ?? lastSavedRef.current;
      try { config = JSON.parse(currentText) as ThemeConfig; } catch { return; }
    }
    saveMutation.mutate({ name: themeName, config });
  }

  function handleDiscard() {
    const saved = lastSavedRef.current;
    // Reset JSON editor
    if (editorViewRef.current) {
      const view = editorViewRef.current;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: saved } });
    }
    // Reset form editor
    try {
      const config = JSON.parse(saved) as ThemeConfig;
      formEditorRef.current?.resetFromConfig(config);
    } catch { /* ignore — malformed saved state unlikely */ }
    setIsDirty(false);
    setHasJsonError(false);
    setFormTabJsonError(false);
  }

  // Navigation guard
  const { status, proceed, reset } = useBlocker({
    shouldBlockFn: () => isDirtyRef.current,
    withResolver: true,
    enableBeforeUnload: true,
  });

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full -m-8">
      {/* Sticky header */}
      <div className="sticky top-0 z-10 bg-card/80 backdrop-blur-xl border-b border-border/60 px-8 py-3 flex items-center justify-between gap-4">
        <input
          type="text"
          value={themeName}
          onChange={(e) => {
            setThemeName(e.target.value);
            setIsDirty(true);
          }}
          className="text-lg font-semibold bg-transparent border-none outline-none focus:ring-2 focus:ring-ring/30 rounded-lg px-2 py-1 -ml-2 transition-all"
        />
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleDiscard}
            disabled={!isDirty || saveMutation.isPending}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Discard
          </Button>
          <Button
            size="sm"
            onClick={handleSave}
            disabled={saveMutation.isPending || (activeTab === 'json' && hasJsonError)}
            title={activeTab === 'json' && hasJsonError ? 'Fix JSON errors before saving' : undefined}
            className="relative"
          >
            {isDirty && !(activeTab === 'json' && hasJsonError) && (
              <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-card" />
            )}
            <Save className="h-3.5 w-3.5" />
            {saveMutation.isPending ? 'Saving...' : 'Save'}
          </Button>
        </div>
      </div>

      {/* Editor + Preview split */}
      <div className="flex flex-1 overflow-hidden lg:flex-row flex-col">
        {/* Editor pane: 60% on large screens, full-width on small */}
        <div className="lg:w-3/5 w-full overflow-auto">
          <Tabs value={activeTab} onValueChange={(v) => handleTabChange(v as 'form' | 'json')}>
            <TabsList className="mx-6 mt-6">
              <TabsTrigger value="form">Form</TabsTrigger>
              <TabsTrigger value="json">JSON</TabsTrigger>
            </TabsList>

            <TabsContent value="form" className="p-6">
              {formTabJsonError && (
                <div className="mb-4 flex items-center gap-2 text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  JSON has errors — fix them in the JSON tab first before switching to Form
                </div>
              )}
              {error ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">Failed to load theme.</div>
              ) : isLoading || !lastValidConfig ? (
                <div className="space-y-4">
                  {[...Array(6)].map((_, i) => <div key={i} className="skeleton h-10 w-full" />)}
                </div>
              ) : (
                <ThemeFormEditor
                  ref={formEditorRef}
                  config={lastValidConfig}
                  onConfigChange={handleFormConfigChange}
                  onLayoutTabChange={setPreviewPlatform}
                />
              )}
            </TabsContent>

            <TabsContent value="json" className="p-6">
              {lastValidConfig?.apple_pass_style === 'storeCard' && (lastValidConfig.positions?.primary?.length ?? 0) > 0 && (
                <div className="mb-4 flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  Store Card does not display primary fields — <code className="font-mono">positions.primary</code> will be ignored by Apple Wallet.
                </div>
              )}
              {isLoading ? (
                <div className="skeleton h-80 w-full" />
              ) : error ? (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">Failed to load theme.</div>
              ) : (
                <JsonEditor
                  key={jsonEditorSeed.key}
                  initialValue={jsonEditorSeed.value}
                  onChange={handleEditorChange}
                  viewRef={editorViewRef}
                />
              )}
            </TabsContent>
          </Tabs>
        </div>

        {/* Preview pane: 40% on large screens, full-width on small */}
        <div className="lg:w-2/5 w-full overflow-auto p-6 border-l lg:border-l border-t lg:border-t-0 border-border/60 bg-muted/20">
          {hasJsonError && (
            <div className="mb-4 flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Fix JSON errors to update preview
            </div>
          )}
          {lastValidConfig ? (
            <PassPreviewWidget
              config={lastValidConfig}
              platform={previewPlatform}
              onPlatformChange={setPreviewPlatform}
            />
          ) : (
            <div className="text-sm text-muted-foreground">
              {hasJsonError ? 'Preview unavailable \u2014 fix JSON errors' : 'Type valid JSON to see preview'}
            </div>
          )}
        </div>
      </div>

      {/* Navigation guard dialog */}
      {status === 'blocked' && (
        <Dialog open>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Unsaved Changes</DialogTitle>
              <DialogDescription>
                You have unsaved changes. Leave without saving?
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={reset}>Stay</Button>
              <Button variant="destructive" onClick={proceed}>Leave</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
