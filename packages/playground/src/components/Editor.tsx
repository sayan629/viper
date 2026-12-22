import { useEffect, useRef } from 'react';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';

const initialSource = 'print("Hello, Viper!")\n';

export function Editor() {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!container.current) return;
    const view = new EditorView({
      parent: container.current,
      state: EditorState.create({
        doc: initialSource,
        extensions: [
          lineNumbers(),
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.theme(
            {
              '&': { color: '#e2e8f0', backgroundColor: '#101b30' },
              '.cm-content': { caretColor: '#a78bfa' },
              '.cm-cursor': { borderLeftColor: '#a78bfa' },
            },
            { dark: true },
          ),
          EditorView.contentAttributes.of({ 'aria-label': 'Viper source code' }),
        ],
      }),
    });
    return () => view.destroy();
  }, []);

  return <div ref={container} className="editor-surface" />;
}
