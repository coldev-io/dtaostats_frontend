// The page: load the data, render the screen.
import { load } from './data.js';
import { DEFAULT_VIEW, PROMPT, screen } from './render.js';

const el = document.getElementById('screen');

async function refresh() {
  try {
    const data = await load('.');
    el.innerHTML = screen(data, DEFAULT_VIEW, { sticky: true });
  } catch (e) {
    el.innerHTML = `<span>${PROMPT}python tokenomics.py --step 20</span>\n<b class="problem">${e.message}</b>\n`;
  }
}

refresh();
