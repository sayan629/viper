import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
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
type OutputTab = 'output' | 'diagnostics';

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
  const [tab, setTab] = useState<OutputTab>('output');
  const [split, setSplit] = useState(50);
  const editor = useRef<EditorHandle>(null);
  const controller = useRef<ExecutionController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const workspace = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const receive = (event: ExecutionEvent) => {
      if (event.type === 'finished') {
        setResult(event.result);
        setTab(event.result.diagnostics.length ? 'diagnostics' : 'output');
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
    setTab('output');
    controller.current?.run({ source });
  }, [source, status]);

  const replaceSource = (next: string) => {
    controller.current?.stop();
    setSource(next);
    setResult(null);
    setStatus('idle');
    setNotice('');
    setShareLink('');
    setTab('output');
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
    link.download = 'main.vpr';
    link.click();
    URL.revokeObjectURL(url);
  };

  const resize = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const bounds = workspace.current?.getBoundingClientRect();
    if (bounds)
      setSplit(
        Math.max(
          25,
          Math.min(75, (100 * (event.clientX - bounds.left)) / bounds.width),
        ),
      );
  };

  const resizeWithKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    setSplit((value) =>
      Math.max(25, Math.min(75, value + (event.key === 'ArrowRight' ? 5 : -5))),
    );
  };

  const stale = result !== null && source !== runSource;
  return (
    <main className="ide" aria-label="Viper playground">
      <div
        className="workspace"
        ref={workspace}
        style={{
          gridTemplateColumns: `minmax(0, ${split}fr) 6px minmax(0, ${100 - split}fr)`,
        }}
      >
        <section className="pane source-pane" aria-label="Source editor">
          <div className="pane-bar">
            <span className="pane-tab active">main.vpr</span>
            <div className="bar-actions">
              <label className="example-select">
                <span className="sr-only">Load example</span>
                <select
                  value={selected}
                  onChange={(event) => {
                    const id = event.target.value;
                    const example = examples.find((item) => item.id === id);
                    if (example) replaceSource(example.source);
                    setSelected(id);
                  }}
                >
                  <option value="">Examples</option>
                  {examples.map(({ id }) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
              </label>
              {status === 'running' ? (
                <button
                  className="run-button"
                  onClick={() => controller.current?.stop()}
                >
                  ■ Stop
                </button>
              ) : (
                <button
                  className="run-button"
                  onClick={run}
                  disabled={source.length > MAX_SOURCE_LENGTH}
                >
                  Run ▶
                </button>
              )}
            </div>
          </div>
          <Suspense
            fallback={
              <p className="loading" role="status">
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
          {source.length > MAX_SOURCE_LENGTH && (
            <p className="source-warning" role="alert">
              Source exceeds the playground size limit.
            </p>
          )}
        </section>
        <div
          className="splitter"
          role="separator"
          aria-label="Resize editor and output"
          aria-orientation="vertical"
          aria-valuemin={25}
          aria-valuemax={75}
          aria-valuenow={Math.round(split)}
          tabIndex={0}
          onPointerDown={(event) =>
            event.currentTarget.setPointerCapture(event.pointerId)
          }
          onPointerMove={resize}
          onKeyDown={resizeWithKeys}
        >
          <span />
        </div>
        <section className="pane output-pane" aria-label="Execution results">
          <div className="pane-bar">
            <div className="output-tabs" aria-label="Result views">
              <button
                className={`pane-tab ${tab === 'output' ? 'active' : ''}`}
                aria-pressed={tab === 'output'}
                onClick={() => setTab('output')}
              >
                Output
              </button>
              <button
                className={`pane-tab ${tab === 'diagnostics' ? 'active' : ''}`}
                aria-pressed={tab === 'diagnostics'}
                onClick={() => setTab('diagnostics')}
              >
                Diagnostics
                {result?.diagnostics.length
                  ? ` (${result.diagnostics.length})`
                  : ''}
              </button>
            </div>
            <div className="bar-actions">
              <button
                className="icon-button"
                title="Share program"
                aria-label="Share program"
                onClick={() => void share()}
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.7"
                  aria-hidden="true"
                >
                  <circle cx="18" cy="5" r="3" />
                  <circle cx="6" cy="12" r="3" />
                  <circle cx="18" cy="19" r="3" />
                  <path d="m9 10 6-4M9 14l6 4" />
                </svg>
              </button>
              <details className="actions-menu" ref={menu}>
                <summary
                  className="icon-button"
                  aria-label="Program actions"
                  title="Program actions"
                >
                  ⋮
                </summary>
                <div
                  className="menu-items"
                  onClick={() => {
                    if (menu.current) menu.current.open = false;
                  }}
                >
                  <button onClick={() => fileInput.current?.click()}>
                    Open .vpr
                  </button>
                  <button onClick={download}>Download .vpr</button>
                  <button
                    onClick={() => {
                      replaceSource(INITIAL_SOURCE);
                      setSelected('');
                    }}
                  >
                    Reset editor
                  </button>
                  <button
                    onClick={() => {
                      setResult(null);
                      setNotice('');
                      if (status !== 'running') setStatus('idle');
                    }}
                  >
                    Clear output
                  </button>
                </div>
              </details>
            </div>
          </div>
          <input
            ref={fileInput}
            type="file"
            accept=".vpr,text/plain"
            hidden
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
          <div className="result-body">
            <p className="status-line" role="status">
              {
                {
                  idle: '',
                  running: 'Running in worker',
                  finished: 'Execution finished',
                  stopped: 'Execution stopped',
                  failed: 'Execution failed',
                }[status]
              }
              {stale && ' · Results from an earlier edit'}
            </p>
            {tab === 'output' ? (
              <pre className="console-output" aria-label="Program output">
                {result?.output.join('') ||
                  (status === 'finished' ? 'No output.' : '')}
              </pre>
            ) : result?.diagnostics.length ? (
              <ul className="diagnostics-list">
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
                      <strong>
                        {diagnostic.category} · {diagnostic.line}:
                        {diagnostic.column}
                      </strong>
                      <span>{diagnostic.message}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="empty-state">No diagnostics.</p>
            )}
            {notice && (
              <p className="notice" role="status">
                {notice}
              </p>
            )}
            {shareLink && (
              <label className="share-field">
                Share link
                <input
                  readOnly
                  value={shareLink}
                  onFocus={(event) => event.target.select()}
                />
              </label>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
