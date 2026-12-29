export type GridEngineErrorCode =
  | 'BACKPRESSURE'
  | 'CANCELLED'
  | 'DATA_SOURCE'
  | 'DESTROYED'
  | 'DUPLICATE_ID'
  | 'INVALID_ARGUMENT'
  | 'INVALID_STATE'
  | 'LOAD'
  | 'MEMORY_LIMIT'
  | 'MUTATION_CONFLICT'
  | 'NOT_FOUND'
  | 'QUERY'
  | 'STALE'
  | 'UNSUPPORTED'
  | 'WORKER';

/** Every error Grid Engine throws. `code` tells the cases apart. */
export class GridEngineError extends Error {
  readonly code: GridEngineErrorCode;

  constructor(code: GridEngineErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'GridEngineError';
    this.code = code;
  }
}

/** Whether an error comes from Grid Engine, optionally with a given code. */
export function isGridEngineError(
  error: unknown,
  code?: GridEngineErrorCode,
): error is GridEngineError {
  return error instanceof GridEngineError && (code === undefined || error.code === code);
}

/** True for cancellations and superseded work, which callers usually ignore. */
export function isAbortLike(error: unknown): boolean {
  return (
    isGridEngineError(error, 'CANCELLED') ||
    isGridEngineError(error, 'STALE') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

export function cancelledError(message = 'The operation was cancelled.'): GridEngineError {
  return new GridEngineError('CANCELLED', message);
}
