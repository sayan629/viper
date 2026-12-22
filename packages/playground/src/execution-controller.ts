import type { ExecutionRequest, ExecutionResponse } from './protocol';

type WorkerResponse = ExecutionResponse | { internalError: string };

export interface ExecutionWorker {
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  postMessage(message: ExecutionRequest): void;
  terminate(): void;
}

export type ExecutionEvent =
  | { type: 'running' }
  | { type: 'finished'; result: ExecutionResponse }
  | { type: 'stopped' }
  | { type: 'failed'; message: string };

/** Each run owns a worker. Termination also interrupts synchronous core execution. */
export class ExecutionController {
  private worker: ExecutionWorker | null = null;

  constructor(
    private readonly notify: (event: ExecutionEvent) => void,
    private readonly createWorker: () => ExecutionWorker = () =>
      new Worker(new URL('./execution.worker.ts', import.meta.url), {
        type: 'module',
      }),
  ) {}

  run(request: ExecutionRequest): void {
    this.dispose();
    let worker: ExecutionWorker;
    try {
      worker = this.createWorker();
    } catch {
      this.notify({
        type: 'failed',
        message: 'Unable to start the execution worker.',
      });
      return;
    }
    this.worker = worker;
    worker.onmessage = ({ data }) => {
      if (this.worker !== worker) return;
      this.dispose();
      if ('internalError' in data)
        this.notify({ type: 'failed', message: data.internalError });
      else this.notify({ type: 'finished', result: data });
    };
    worker.onerror = () => {
      if (this.worker !== worker) return;
      this.dispose();
      this.notify({ type: 'failed', message: 'The execution worker failed.' });
    };
    this.notify({ type: 'running' });
    try {
      worker.postMessage(request);
    } catch {
      this.dispose();
      this.notify({
        type: 'failed',
        message: 'Unable to send the program to the worker.',
      });
    }
  }

  stop(): void {
    if (!this.worker) return;
    this.dispose();
    this.notify({ type: 'stopped' });
  }

  dispose(): void {
    const worker = this.worker;
    this.worker = null;
    if (worker) {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
    }
  }
}
