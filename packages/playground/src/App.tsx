import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import type { EditorHandle } from './components/Editor';
import { examples, INITIAL_SOURCE } from './examples';
import {
  ExecutionController,
  type ExecutionEvent,
} from './execution-controller';
import { MAX_SOURCE_LENGTH, type ExecutionResponse } from './protocol';
import { decodeShare, encodeShare } from './share';

const Editor = lazy(() =>
  import('./components/Editor').then((module) => ({ default: module.Editor })),
);

type Status = 'idle' | 'running' | 'finished' | 'stopped' | 'failed';

function initialProgram(): { source: string; notice: string } {
  try {
    return {
      source: decodeShare(window.location.hash) ?? INITIAL_SOURCE,
      notice: '',
    };
  } catch {
    return {
      source: INITIAL_SOURCE,
      notice: 'The shared program link is invalid.',
    };
  }
}

export function App() {
  const [initial] = useState(initialProgram);
  const [source, setSource] = useState(initial.source);
  const [notice, setNotice] = useState(initial.notice);
  const [selected, setSelected] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [result, setResult] = useState<ExecutionResponse | null>(null);
  const [runSource, setRunSource] = useState('');
  const [shareLink, setShareLink] = useState('');
  const editor = useRef<EditorHandle>(null);
  const controller = useRef<ExecutionController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const receive = (event: ExecutionEvent) => {
      if (event.type === 'finished') {
        setResult(event.result);
        setStatus('finished');
      } else if (event.type === 'failed') {
        setNotice(event.message);
        setStatus('failed');
      } else {
        setStatus(event.type);
      }
    };
    const current = new ExecutionController(receive);
    controller.current = current;
    return () => {
      current.dispose();
      controller.current = null;
    };
  }, []);

  const run = useCallback(() => {
    if (status === 'running') return;
    if (source.length > MAX_SOURCE_LENGTH) {
      setNotice('Source exceeds the playground size limit.');
      return;
    }
    setNotice('');
    setResult(null);
    setRunSource(source);
    controller.current?.run({ source });
  }, [source, status]);

  const replaceSource = (next: string) => {
    controller.current?.stop();
    setSource(next);
    setResult(null);
    setStatus('idle');
    setNotice('');
    setShareLink('');
  };

  const share = async () => {
    try {
      const url = new URL(window.location.href);
      url.hash = encodeShare(source);
      setShareLink(url.toString());
      try {
        await navigator.clipboard.writeText(url.toString());
        setNotice('Share link copied.');
      } catch {
        setNotice('Select and copy the share link below.');
      }
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : 'Unable to share this program.',
      );
    }
  };

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([source], { type: 'text/plain;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'program.vpr';
    link.click();
    URL.revokeObjectURL(url);
  };

  const stale = result !== null && source !== runSource;
  return (
    <main className="mx-auto max-w-[1500px] px-4 py-6 sm:px-8 lg:px-12">
      <header className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-slate-700/70 pb-6">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.24em] text-cyan-300">
            <span className="h-2 w-2 rounded-full bg-cyan-300" /> Viper language
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-slate-50 sm:text-4xl">
            Playground
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            Write, run and share Viper programs in your browser.
          </p>
        </div>
        <span className="rounded-full border border-slate-700 px-3 py-1 text-xs text-slate-400">
          Local execution
        </span>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="panel min-w-0" aria-labelledby="editor-heading">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Workspace</p>
              <h2 id="editor-heading" className="panel-title">
                Source editor
              </h2>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-400">
              Example
              <select
                className="control max-w-44"
                value={selected}
                onChange={(event) => {
                  const id = event.target.value;
                  const example = examples.find((item) => item.id === id);
                  if (example) replaceSource(example.source);
                  setSelected(id);
                }}
              >
                <option value="">Custom</option>
                {examples.map(({ id }) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="px-4 pb-4 sm:px-5">
            <Suspense
              fallback={
                <p role="status" className="py-4 text-sm text-slate-400">
                  Loading editor…
                </p>
              }
            >
              <Editor
                ref={editor}
                value={source}
                onRun={run}
                onChange={(next) => {
                  setSource(next);
                  setSelected('');
                  setShareLink('');
                }}
              />
            </Suspense>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                className="button-primary"
                onClick={run}
                disabled={
                  status === 'running' || source.length > MAX_SOURCE_LENGTH
                }
              >
                Run program
              </button>
              <button
                className="button"
                onClick={() => controller.current?.stop()}
                disabled={status !== 'running'}
              >
                Stop
              </button>
              <span className="ml-auto text-xs text-slate-500">
                Ctrl / Cmd + Enter
              </span>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-700/70 pt-4">
              <input
                ref={fileInput}
                type="file"
                accept=".vpr,text/plain"
                className="hidden"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (!file) return;
                  if (file.size > MAX_SOURCE_LENGTH * 4) {
                    setNotice('File exceeds the source size limit.');
                    return;
                  }
                  try {
                    const text = await file.text();
                    if (text.length > MAX_SOURCE_LENGTH) {
                      setNotice('File exceeds the source size limit.');
                      return;
                    }
                    replaceSource(text);
                    setSelected('');
                  } catch {
                    setNotice('Unable to read the selected file.');
                  }
                }}
              />
              <button
                className="button"
                onClick={() => fileInput.current?.click()}
              >
                Open .vpr
              </button>
              <button className="button" onClick={download}>
                Download
              </button>
              <button
                className="button"
                onClick={() => {
                  replaceSource(INITIAL_SOURCE);
                  setSelected('');
                }}
              >
                Reset
              </button>
              <button className="button" onClick={() => void share()}>
                Share
              </button>
            </div>
            {shareLink && (
              <label className="mt-3 block text-xs text-slate-400">
                Share link
                <input
                  className="control mt-1 w-full"
                  readOnly
                  value={shareLink}
                  onFocus={(event) => event.target.select()}
                />
              </label>
            )}
            {source.length > MAX_SOURCE_LENGTH && (
              <p role="alert" className="mt-3 text-sm text-amber-300">
                Source exceeds the playground size limit.
              </p>
            )}
          </div>
        </section>

        <section className="panel min-w-0" aria-labelledby="output-heading">
          <div className="panel-header">
            <div>
              <p className="eyebrow">Execution</p>
              <h2 id="output-heading" className="panel-title">
                Output
              </h2>
            </div>
            <button
              className="button"
              onClick={() => {
                setResult(null);
                setNotice('');
                if (status !== 'running') setStatus('idle');
              }}
            >
              Clear
            </button>
          </div>
          <div className="px-4 pb-5 sm:px-5">
            <p role="status" className="mb-3 text-xs text-slate-400">
              {
                {
                  idle: 'Ready',
                  running: 'Running in worker',
                  finished: 'Execution finished',
                  stopped: 'Execution stopped',
                  failed: 'Execution failed',
                }[status]
              }
              {stale ? ' - Results are from an earlier edit' : ''}
            </p>
            <pre aria-label="Program output" className="console-output">
              {result?.output.join('') ||
                (status === 'idle'
                  ? 'Run a program to see its output.'
                  : 'No output.')}
            </pre>
            {result && result.diagnostics.length > 0 && (
              <div className="mt-4">
                <h3 className="mb-2 text-sm font-semibold text-rose-300">
                  Diagnostics
                </h3>
                <ul className="space-y-2">
                  {result.diagnostics.map((diagnostic, index) => (
                    <li key={index}>
                      <button
                        className="diagnostic"
                        disabled={stale}
                        onClick={() =>
                          editor.current?.focusLocation(
                            diagnostic.line,
                            diagnostic.column,
                            diagnostic.endLine,
                            diagnostic.endColumn,
                          )
                        }
                      >
                        <span className="font-semibold">
                          {diagnostic.category}
                        </span>
                        <span className="ml-2 text-xs">
                          {diagnostic.line}:{diagnostic.column}
                        </span>
                        <span className="mt-1 block">{diagnostic.message}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {notice && (
              <p role="status" className="mt-3 text-sm text-amber-300">
                {notice}
              </p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
