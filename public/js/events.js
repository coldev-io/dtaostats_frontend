// DOM event wiring. Every user action is forwarded to a handler supplied by
// main.js, so this file holds no state of its own.

const $ = (id) => document.getElementById(id);
const plainClick = (e) => !e.ctrlKey && !e.metaKey && !e.shiftKey && e.button === 0;

/**
 * on: { action(name), preset(name), sort(key), pin(rowEl),
 *       filter(text), column(id, checked), key(name) -> bool, hashchange(), storage(e) }
 */
export function bindEvents(on) {
  document.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]');
    if (act) { e.preventDefault(); on.action(act.dataset.act); return; }
    const preset = e.target.closest('[data-preset]');
    if (preset) { on.preset(preset.dataset.preset); return; }
    const sortLink = e.target.closest('th a[data-sort], #text-head a[data-sort]');
    if (sortLink && plainClick(e)) { e.preventDefault(); on.sort(sortLink.dataset.sort); return; }
    // click on a row (outside links, not while selecting text) pins it
    const row = e.target.closest('#body tr, #text-body i');
    if (row && !e.target.closest('a') && !String(window.getSelection())) on.pin(row);
  });

  $('colpicker-list').addEventListener('change', (e) => {
    if (e.target.dataset.col) on.column(e.target.dataset.col, e.target.checked);
  });

  let debounce = 0;
  $('filter').addEventListener('input', (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => on.filter(e.target.value.trim()), 120);
  });

  document.addEventListener('keydown', (e) => {
    const typing = e.target.matches('input, textarea, select');
    if (e.key === 'Escape') {
      if (typing && e.target.id === 'filter') {
        e.target.value = '';
        e.target.dispatchEvent(new Event('input'));
        e.target.blur();
      }
      on.key('Escape');
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (on.key(e.key)) e.preventDefault();
  });

  window.addEventListener('hashchange', on.hashchange);
  window.addEventListener('storage', on.storage);
}
