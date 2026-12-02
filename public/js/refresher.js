// The auto-refresh loop: one run at a time, a timer for the next one,
// exponential backoff on failures, no polling while the tab is hidden.

/**
 * Seconds until the next run: the base interval, or after `failures`
 * consecutive failures 2x, 4x ... the interval, the backoff capped at
 * 10 minutes (an interval above that is kept). Never below 5 s.
 */
export function nextDelay(baseSeconds, failures) {
  const backoff = failures ? Math.min(baseSeconds * 2 ** Math.min(failures, 6), Math.max(baseSeconds, 600)) : baseSeconds;
  return Math.max(5, backoff);
}

/**
 * `run()` does one refresh and resolves to true on success; it may throw.
 * `onError(e)` is told about exceptions, `onSettled()` after every run.
 */
export function createRefresher({ intervalSeconds, run, onError = () => {}, onSettled = () => {} }) {
  const r = { paused: false, loading: false, failures: 0, nextRefreshAt: 0 };
  let timer = 0;

  function schedule() {
    clearTimeout(timer);
    if (!(intervalSeconds > 0) || r.paused) { r.nextRefreshAt = 0; return; }
    const delay = nextDelay(intervalSeconds, r.failures) * 1000;
    r.nextRefreshAt = Date.now() + delay;
    timer = setTimeout(() => { if (!document.hidden) r.refresh(); }, delay);
  }

  r.refresh = async () => {
    if (r.loading) return;
    clearTimeout(timer);
    r.loading = true;
    try {
      r.failures = (await run()) ? 0 : r.failures + 1;
    } catch (e) {
      // never let one bad snapshot stop the loop
      r.failures++;
      onError(e);
    } finally {
      r.loading = false;
      schedule();
      onSettled();
    }
  };

  r.togglePause = () => {
    r.paused = !r.paused;
    if (r.paused) { clearTimeout(timer); r.nextRefreshAt = 0; } else r.refresh();
  };

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !r.paused && intervalSeconds > 0 && Date.now() >= r.nextRefreshAt) r.refresh();
  });
  return r;
}
