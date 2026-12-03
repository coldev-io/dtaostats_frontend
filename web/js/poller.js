// Runs a task now and then again every `seconds`, one run at a time,
// and not at all while the page is hidden.

/**
 * `task` is an async function that handles its own errors. `wake()` runs it at
 * once (first load, tab visible again) and restarts the interval; with
 * `seconds` 0 it only ever runs when woken.
 */
export function createPoller(task, seconds, isHidden = () => false) {
	let timer;
	let running = false;

	async function run() {
		clearTimeout(timer);
		if (running || isHidden()) return;
		running = true;
		try {
			await task();
		} finally {
			running = false;
			if (seconds > 0) timer = setTimeout(run, seconds * 1000);
		}
	}

	return { wake: run };
}
