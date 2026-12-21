import { afterEach, describe, expect, it, vi } from 'vitest';
import { withTimeout } from './timeout';

afterEach(() => vi.useRealTimers());

describe('withTimeout', () => {
  it('passes the value through', async () => {
    await expect(withTimeout(Promise.resolve(7), 50)).resolves.toBe(7);
  });

  it('passes a rejection through', async () => {
    await expect(withTimeout(Promise.reject(new Error('x')), 50)).rejects.toThrow('x');
  });

  it('rejects when the call never settles', async () => {
    vi.useFakeTimers();
    const result = expect(withTimeout(new Promise(() => undefined), 15_000)).rejects.toThrow(
      'No hubo respuesta en 15 s',
    );
    await vi.advanceTimersByTimeAsync(15_000);
    await result;
  });
});
