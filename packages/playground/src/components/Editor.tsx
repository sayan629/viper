import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from '@codemirror/commands';
import { EditorState, Transaction } from '@codemirror/state';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { viperLanguage } from '../viper-language';

export interface EditorHandle {
  focusLocation(
    line: number,
    column: number,
    endLine: number,
    endColumn: number,
  ): void;
}

interface EditorProps {
  readonly value: string;
  readonly onChange: (source: string) => void;
  readonly onRun: () => void;
}

export const Editor = forwardRef<EditorHandle, EditorProps>(function Editor(
  { value, onChange, onRun },
  ref,
) {
  const container = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const callbacks = useRef({ onChange, onRun });
  callbacks.current = { onChange, onRun };
  const initial = useRef(value);
  const syncing = useRef(false);

  useImperativeHandle(
    ref,
    () => ({
      focusLocation(line, column, endLine, endColumn) {
        const editor = view.current;
        if (!editor) return;
        const doc = editor.state.doc;
        const startLine = doc.line(Math.max(1, Math.min(line, doc.lines)));
        const lastLine = doc.line(Math.max(1, Math.min(endLine, doc.lines)));
        const from = Math.min(
          startLine.to,
          startLine.from + Math.max(0, column - 1),
        );
        const to = Math.max(
          from,
          Math.min(lastLine.to, lastLine.from + Math.max(0, endColumn - 1)),
        );
        editor.dispatch({
          selection: { anchor: from, head: to },
          scrollIntoView: true,
        });
        editor.focus();
      },
    }),
    [],
  );

  useEffect(() => {
    if (!container.current) return;
    const editor = new EditorView({
      parent: container.current,
      state: EditorState.create({
        doc: initial.current,
        extensions: [
          lineNumbers(),
          history(),
          viperLanguage,
          keymap.of([
            {
              key: 'Mod-Enter',
              run: () => {
                callbacks.current.onRun();
                return true;
              },
            },
            indentWithTab,
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !syncing.current)
              callbacks.current.onChange(update.state.doc.toString());
          }),
          EditorView.theme(
            {
              '&': { color: '#e2e8f0', backgroundColor: '#1d2330' },
              '.cm-content': { caretColor: '#a78bfa' },
              '.cm-cursor': { borderLeftColor: '#a78bfa' },
              '&.cm-focused .cm-selectionBackground, .cm-selectionBackground': {
                backgroundColor: '#334a70',
              },
            },
            { dark: true },
          ),
          EditorView.contentAttributes.of({
            'aria-label': 'Viper source code',
          }),
        ],
      }),
    });
    view.current = editor;
    return () => {
      view.current = null;
      editor.destroy();
    };
  }, []);

  useEffect(() => {
    const editor = view.current;
    if (editor && editor.state.doc.toString() !== value) {
      syncing.current = true;
      try {
        editor.dispatch({
          changes: { from: 0, to: editor.state.doc.length, insert: value },
          annotations: Transaction.addToHistory.of(false),
        });
      } finally {
        syncing.current = false;
      }
    }
  }, [value]);

  return <div ref={container} className="editor-surface" />;
});
