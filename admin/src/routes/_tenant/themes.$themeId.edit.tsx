import { createFileRoute, useNavigate, useBlocker } from '@tanstack/react-router';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, useEffect } from 'react';
import { toast } from 'sonner';
import type { EditorView } from '@codemirror/view';
import { apiFetch } from '@/lib/api-client';
import { JsonEditor } from '@/components/theme-editor/JsonEditor';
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

  const [themeName, setThemeName] = useState(initialName);
  const [isDirty, setIsDirty] = useState(false);
  const [hasJsonError, setHasJsonError] = useState(false);
  const [lastValidConfig, setLastValidConfig] = useState<ThemeConfig | null>(null);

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
    if (hasJsonError || saveMutation.isPending) return;
    const currentText = editorViewRef.current?.state.doc.toString() ?? lastSavedRef.current;
    try {
      const config = JSON.parse(currentText) as ThemeConfig;
      saveMutation.mutate({ name: themeName, config });
    } catch {
      // hasJsonError should have caught this
    }
  }

  function handleDiscard() {
    const saved = lastSavedRef.current;
    if (editorViewRef.current) {
      const view = editorViewRef.current;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: saved },
      });
    }
    setIsDirty(false);
    setHasJsonError(false);
  }

  // Navigation guard
  const { status, proceed, reset } = useBlocker({
    shouldBlockFn: () => isDirty,
    withResolver: true,
    enableBeforeUnload: true,
  });

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full">
      {/* Sticky header */}
      <div className="sticky top-0 z-10 bg-background border-b px-6 py-3 flex items-center justify-between gap-4">
        <input
          type="text"
          value={themeName}
          onChange={(e) => {
            setThemeName(e.target.value);
            setIsDirty(true);
          }}
          className="text-lg font-semibold bg-transparent border-none outline-none focus:ring-1 focus:ring-ring rounded px-1 -ml-1"
        />
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleDiscard}
            disabled={!isDirty || saveMutation.isPending}
          >
            Discard
          </Button>
          <Button
            size="sm"
            onClick={handleSave}
            disabled={hasJsonError || saveMutation.isPending}
            title={hasJsonError ? 'Fix JSON errors before saving' : undefined}
            className="relative"
          >
            {isDirty && !hasJsonError && (
              <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-orange-400" />
            )}
            {saveMutation.isPending ? 'Saving...' : 'Save'}
          </Button>
        </div>
      </div>

      {/* Editor + Preview split */}
      <div className="flex flex-1 overflow-hidden lg:flex-row flex-col">
        {/* Editor pane: 60% on large screens, full-width on small */}
        <div className="lg:w-3/5 w-full overflow-auto p-4">
          {isLoading ? (
            <div className="text-sm text-muted-foreground">Loading theme...</div>
          ) : error ? (
            <div className="text-sm text-red-600">Failed to load theme.</div>
          ) : (
            <JsonEditor
              initialValue={initialJson}
              onChange={handleEditorChange}
              viewRef={editorViewRef}
            />
          )}
        </div>

        {/* Preview pane: 40% on large screens, full-width on small */}
        <div className="lg:w-2/5 w-full overflow-auto p-4 border-l lg:border-l border-t lg:border-t-0">
          {hasJsonError && (
            <div className="mb-3 text-xs text-amber-600 bg-amber-50 border border-amber-200 rounded px-3 py-2">
              Fix JSON errors to update preview
            </div>
          )}
          {lastValidConfig ? (
            <PassPreviewWidget config={lastValidConfig} />
          ) : (
            <div className="text-sm text-muted-foreground">
              {hasJsonError ? 'Preview unavailable — fix JSON errors' : 'Type valid JSON to see preview'}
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
