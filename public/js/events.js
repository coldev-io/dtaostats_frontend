// DOM event wiring. Every user action is forwarded to a handler supplied by
// main.js, so this file holds no state of its own.

const $ = (id) => document.getElementById(id);
const plainClick = (e) => !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0;

/**
 * on: { action(name), preset(name), sort(key), pin(rowEl), column(id),
 *       command(text, final), commandReset(), key(name) -> bool, hashchange(), storage(e) }
 */
export function bindEvents(on) {
  document.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]');
    if (act) { e.preventDefault(); on.action(act.dataset.act); return; }
    const preset = e.target.closest('[data-preset]');
    if (preset) { on.preset(preset.dataset.preset); return; }
    const col = e.target.closest('[data-col]');
    if (col) { if (col.getAttribute('aria-disabled') !== 'true') on.column(col.dataset.col); return; }
    const sortLink = e.target.closest('th a[data-sort], #text-head a[data-sort]');
    if (sortLink && plainClick(e)) { e.preventDefault(); on.sort(sortLink.dataset.sort); return; }
    // click on a row (outside links, not while selecting text) pins it
    const row = e.target.closest('#body tr, #text-body i');
    if (row && !e.target.closest('a') && !String(window.getSelection())) on.pin(row);
  });

  // the prompt line: valid edits apply as you type, Enter applies and
  // reports errors, Esc throws the edit away
  const cmd = $('cmd');
  let debounce = 0;
  cmd.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => on.command(cmd.value, false), 200);
  });
  cmd.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { clearTimeout(debounce); e.preventDefault(); on.command(cmd.value, true); }
    if (e.key === 'Escape') { clearTimeout(debounce); on.commandReset(); cmd.blur(); }
  });

  document.addEventListener('keydown', (e) => {
    const typing = e.target.matches('input, textarea, select');
    if (e.key === 'Escape' && !typing) { on.key('Escape'); return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (on.key(e.key)) e.preventDefault();
  });

  window.addEventListener('hashchange', on.hashchange);
  window.addEventListener('storage', on.storage);
}
