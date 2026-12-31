export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.WORKER_INLINE === '0') return;
  (await import('./lib/reading')).startWorker();
}
