import assert from 'node:assert/strict';
import test from 'node:test';
import { createPoller } from '../web/js/poller.js';

/** Let pending promise callbacks run. */
const settle = () => new Promise((resolve) => { setImmediate(resolve); });

test('runs at once, then again after every interval', async (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	let runs = 0;
	const poller = createPoller(async () => { runs++; }, 12);
	poller.wake();
	await settle();
	assert.equal(runs, 1);
	t.mock.timers.tick(11999);
	await settle();
	assert.equal(runs, 1);
	t.mock.timers.tick(1);
	await settle();
	assert.equal(runs, 2);
	t.mock.timers.tick(12000);
	await settle();
	assert.equal(runs, 3);
});

test('the interval counts from the end of a run and runs never overlap', async (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	let started = 0;
	let finish;
	const poller = createPoller(() => {
		started++;
		return new Promise((resolve) => { finish = resolve; });
	}, 12);
	poller.wake();
	await settle();
	t.mock.timers.tick(60000);
	poller.wake();
	await settle();
	assert.equal(started, 1, 'a slow run is not joined by a second one');
	finish();
	await settle();
	t.mock.timers.tick(11999);
	await settle();
	assert.equal(started, 1);
	t.mock.timers.tick(1);
	await settle();
	assert.equal(started, 2);
});

test('does not run while the page is hidden and resumes at once when woken', async (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	let runs = 0;
	let hidden = false;
	const poller = createPoller(async () => { runs++; }, 12, () => hidden);
	poller.wake();
	await settle();
	assert.equal(runs, 1);

	hidden = true;
	poller.wake(); // what the visibilitychange handler does
	t.mock.timers.tick(120000);
	await settle();
	assert.equal(runs, 1, 'no polling in a hidden tab');

	hidden = false;
	poller.wake();
	await settle();
	assert.equal(runs, 2, 'fresh data as soon as the tab is visible');
	t.mock.timers.tick(12000);
	await settle();
	assert.equal(runs, 3, 'and the interval is running again');
});

test('waking early restarts the interval instead of adding a second one', async (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	let runs = 0;
	const poller = createPoller(async () => { runs++; }, 12);
	poller.wake();
	await settle();
	t.mock.timers.tick(6000);
	poller.wake();
	await settle();
	assert.equal(runs, 2);
	t.mock.timers.tick(6000);
	await settle();
	assert.equal(runs, 2, 'the timer of the first run was cancelled');
	t.mock.timers.tick(6000);
	await settle();
	assert.equal(runs, 3);
});

test('keeps polling after a run that throws', async (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	let runs = 0;
	const poller = createPoller(async () => {
		runs++;
		if (runs === 1) throw new Error('boom');
	}, 12);
	await assert.rejects(poller.wake(), { message: 'boom' });
	t.mock.timers.tick(12000);
	await settle();
	assert.equal(runs, 2);
});

test('with an interval of 0 it runs only when woken', async (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	let runs = 0;
	const poller = createPoller(async () => { runs++; }, 0);
	poller.wake();
	await settle();
	t.mock.timers.tick(3600000);
	await settle();
	assert.equal(runs, 1);
});
