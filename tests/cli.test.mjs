import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCommand, parseCommand } from '../public/js/cli.js';
import { pipeline } from './helpers.mjs';

const defaults = { sort: { key: 'est_yield', dir: 'desc' }, hide: [] };
const cols = () => pipeline().columns.filter((c) => c.available);

test('the default view prints the original command', () => {
  assert.equal(formatCommand({ sort: defaults.sort, q: '', view: 'text' }, defaults), 'python tokenomics.py --step 20');
  assert.equal(
    formatCommand({ sort: { key: 'tao_in', dir: 'desc' }, q: 'apy>100 !immune', view: 'table' }, defaults),
    'python tokenomics.py --step 20 --sort tao_in --reverse --table | grep apy>100 !immune',
  );
});

test('format and parse round-trip', () => {
  const states = [
    { sort: defaults.sort, q: '', view: 'text' },
    { sort: { key: 'tao_in', dir: 'desc' }, q: '93 1-10', view: 'text' },
    { sort: { key: 'price', dir: 'asc' }, q: '', view: 'table' },
  ];
  for (const s of states) assert.deepEqual(parseCommand(formatCommand(s, defaults), cols(), defaults).state, s);
});

test('columns are named like in the filter; the program name is optional', () => {
  const c = cols();
  assert.deepEqual(parseCommand('--sort τin', c, defaults).state.sort, { key: 'tao_in', dir: 'asc' });
  assert.deepEqual(parseCommand('tokenomics.py --sort=apy --reverse', c, defaults).state.sort, { key: 'apy', dir: 'desc' });
  assert.deepEqual(parseCommand('python tokenomics.py --reverse', c, defaults).state.sort, { key: 'est_yield', dir: 'asc' });
  assert.equal(parseCommand('python tokenomics.py | grep', c, defaults).state.q, '');
  assert.equal(parseCommand('python tokenomics.py -h', c, defaults).help, true);
});

test('errors read like argparse and bash', () => {
  const c = cols();
  const err = (t) => parseCommand(t, c, defaults).error;
  assert.equal(err('python tokenomics.py --sort nope'), "tokenomics.py: error: argument --sort: invalid choice: 'nope'");
  assert.equal(err('python tokenomics.py --sort'), 'tokenomics.py: error: argument --sort: expected one argument');
  assert.equal(err('python tokenomics.py --step x'), "tokenomics.py: error: argument --step: invalid int value: 'x'");
  assert.equal(err('python tokenomics.py --fast -x'), 'tokenomics.py: error: unrecognized arguments: --fast -x');
  assert.equal(err('rm -rf /'), 'bash: rm: command not found');
  assert.equal(err('python tokenomics.py | sort'), 'bash: sort: command not found');
});
