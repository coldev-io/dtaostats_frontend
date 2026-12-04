// The page: view from the URL, load the data, render the screen.
import { load } from './data.js';
import { PROMPT, screen } from './render.js';
import { queryOf, viewFromUrl } from './view.js';

const el = document.getElementById('screen');
const phone = matchMedia('(max-width: 700px)').matches;
const view = viewFromUrl(location, phone);

async function refresh() {
  try {
    const data = await load('.');
    el.innerHTML = screen(data, view, { sticky: true, query: queryOf(view, phone) });
  } catch (e) {
    el.innerHTML = `<span>${PROMPT}python tokenomics.py --step 20</span>\n<b class="problem">${e.message}</b>\n`;
  }
}

refresh();
