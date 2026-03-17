import { useEffect, useRef } from 'react';
import { EditorView, basicSetup } from 'codemirror';
import { EditorState } from '@codemirror/state';
import { json, jsonParseLinter } from '@codemirror/lang-json';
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
          linter(jsonParseLinter()),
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

  return <div ref={containerRef} className="h-full overflow-auto border rounded-md" />;
}
