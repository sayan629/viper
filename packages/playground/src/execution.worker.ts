import { runViper } from './execution';
import type { ExecutionRequest, ExecutionResponse } from './protocol';

interface WorkerPort {
  onmessage: ((event: MessageEvent<ExecutionRequest>) => void) | null;
  postMessage(response: ExecutionResponse | { internalError: string }): void;
}

const port = self as unknown as WorkerPort;
port.onmessage = (event) => {
  try {
    port.postMessage(runViper(event.data));
  } catch {
    port.postMessage({
      internalError: 'An unexpected execution error occurred.',
    });
  }
};
