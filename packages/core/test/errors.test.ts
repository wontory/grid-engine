import { describe, expect, it } from 'vitest';

import { createGridEngine, GridEngineError, isAbortLike, isGridEngineError } from '../src';

describe('GridEngineError', () => {
  it('tells errors apart by code', () => {
    const error = new GridEngineError('LOAD', 'Failed.', { cause: 'network' });
    expect(error).toMatchObject({ name: 'GridEngineError', code: 'LOAD', cause: 'network' });
    expect(isGridEngineError(error)).toBe(true);
    expect(isGridEngineError(error, 'LOAD')).toBe(true);
    expect(isGridEngineError(error, 'NOT_FOUND')).toBe(false);
    expect(isGridEngineError(new Error('Failed.'))).toBe(false);
  });

  it('recognizes cancelled and superseded work', () => {
    expect(isAbortLike(new GridEngineError('CANCELLED', 'Cancelled.'))).toBe(true);
    expect(isAbortLike(new GridEngineError('STALE', 'Superseded.'))).toBe(true);
    expect(isAbortLike(new DOMException('Aborted.', 'AbortError'))).toBe(true);
    expect(isAbortLike(new GridEngineError('QUERY', 'Failed.'))).toBe(false);
  });

  it('is thrown for an unknown row', () => {
    const engine = createGridEngine<{ id: number }>({ data: [{ id: 1 }] });
    expect(() => engine.data.delete(2)).toThrow(
      expect.toSatisfy((error) => isGridEngineError(error, 'NOT_FOUND')),
    );
  });
});
