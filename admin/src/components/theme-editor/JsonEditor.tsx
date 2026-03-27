import { useEffect, useRef } from 'react';
import { EditorView, basicSetup } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { json } from '@codemirror/lang-json';
import { syntaxTree } from '@codemirror/language';
import { linter, lintGutter } from '@codemirror/lint';

interface JsonEditorProps {
  initialValue: string;
  onChange: (value: string, hasError: boolean) => void;
  /** Ref forwarded from parent to enable imperative reset (Discard) */
  viewRef?: React.MutableRefObject<EditorView | null>;
}

export function JsonEditor({ initialValue, onChange, viewRef }: JsonEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const internalViewRef = useRef<EditorView | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    const view = new EditorView({
      state: EditorState.create({
        doc: initialValue,
        extensions: [
          basicSetup,
          json(),
          // Custom linter: combines JSON.parse() for the error message text with
          // the Lezer syntax tree (already computed by json()) for accurate position.
          // jsonParseLinter() marks the whole document on many error types; walking
          // the tree to the first error node gives a tight, per-character marker.
          // V8 position extraction is kept as a fast path when available.
          linter((view) => {
            const text = view.state.doc.toString();
            if (!text.trim()) return [];
            let msg: string;
            let v8pos: number | null = null;
            try {
              JSON.parse(text);
              return [];
            } catch (e) {
              msg = (e as SyntaxError).message;
              const posMatch = /\bat position (\d+)/i.exec(msg);
              if (posMatch) v8pos = Math.min(parseInt(posMatch[1], 10), view.state.doc.length - 1);
            }
            // V8 gave us an exact position — use it directly.
            if (v8pos !== null) {
              return [{ from: v8pos, to: v8pos + 1, severity: 'error' as const, message: msg }];
            }
            // No numeric position in error message (e.g. WebKit/Safari format):
            // walk the Lezer parse tree depth-first to find the first error node.
            const cursor = syntaxTree(view.state).cursor();
            do {
              if (cursor.type.isError) {
                const from = cursor.from;
                const to = cursor.to > from ? cursor.to : from + 1;
                return [{ from, to, severity: 'error' as const, message: msg }];
              }
            } while (cursor.next());
            // Fallback: tree had no error nodes despite JSON.parse() failing.
            return [{ from: 0, to: 1, severity: 'error' as const, message: msg }];
          }),
          lintGutter(),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            const text = update.state.doc.toString();
            try {
              JSON.parse(text);
              onChange(text, false);
            } catch {
              onChange(text, true);
            }
          }),
          EditorView.theme({ '&': { height: '100%', fontSize: '13px' } }),
        ],
      }),
      parent: containerRef.current,
    });

    internalViewRef.current = view;
    if (viewRef) viewRef.current = view;

    return () => {
      view.destroy();
      internalViewRef.current = null;
      if (viewRef) viewRef.current = null;
    };
  }, []); // INTENTIONALLY empty — initialValue seeds the editor ONCE at mount only

  return <div ref={containerRef} className="h-full overflow-auto rounded-lg border border-border bg-card shadow-sm" />;
}
