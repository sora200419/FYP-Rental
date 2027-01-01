import { after } from 'next/server';

/**
 * Schedules non-blocking work via Next.js `after()` so serverless runtimes keep
 * the execution context alive after sending the HTTP response. Falls back to
 * immediate detached execution when invoked outside a Next.js request scope
 * (e.g. direct Vitest route handler tests).
 */
export function runAfterResponse(
  task: () => Promise<unknown> | unknown,
  label = 'background-task',
): void {
  const safeTask = async () => {
    try {
      await task();
    } catch (err) {
      console.error(`[${label}] failed:`, err);
    }
  };

  try {
    after(safeTask);
  } catch {
    void safeTask();
  }
}
