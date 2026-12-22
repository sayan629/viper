import { Editor } from './components/Editor';

export function App() {
  return (
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-10">
      <header className="mb-8 border-b border-slate-700 pb-6">
        <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-cyan-300">
          Viper
        </p>
        <h1 className="text-3xl font-semibold text-slate-100">Playground</h1>
        <p className="mt-2 text-slate-400">Edit Viper source in your browser.</p>
      </header>
      <section aria-labelledby="editor-heading">
        <h2 id="editor-heading" className="mb-3 text-sm font-medium text-violet-300">
          Source editor
        </h2>
        <Editor />
      </section>
    </main>
  );
}
