// App shell: tabs, messages, and wiring the views to the store.
import { createFirestoreStore } from './firebase-store.js';
import { emptyData } from './logic.js';
import { renderLeads } from './leads.js';
import { renderDashboard } from './dashboard.js';
import { renderFeedback } from './feedback.js';
import { renderGuide } from './guide.js';

const VIEWS = { dashboard: renderDashboard, leads: renderLeads, feedback: renderFeedback, guide: renderGuide };
const MESSAGE_MS = 5000;

const store = createFirestoreStore();
const main = document.getElementById('main');
const messageEl = document.getElementById('message');
const errorEl = document.getElementById('storage-error');
let data = emptyData();
let tab = 'dashboard';
let messageTimer = 0;
let loaded = false;
let stale = false;

function notify(text, kind = 'ok') {
  clearTimeout(messageTimer);
  messageEl.textContent = text;
  messageEl.className = kind === 'error' ? 'message message--error' : 'message';
  messageEl.hidden = false;
  if (kind !== 'error') messageTimer = setTimeout(() => { messageEl.hidden = true; }, MESSAGE_MS);
}

function showStorageError(text) {
  errorEl.textContent = text;
  errorEl.hidden = !text;
}

/** Runs a store call, shows success or the error. Returns true on success. */
async function run(fn, okText) {
  try {
    await fn();
    showStorageError('');
    notify(okText);
    return true;
  } catch (err) {
    notify(err?.message || 'Something went wrong. Please try again.', 'error');
    return false;
  }
}

const ctx = { store, data: () => data, notify, run, render };

function render() {
  document.querySelectorAll('[role="tab"]').forEach((b) => {
    const active = b.dataset.tab === tab;
    b.setAttribute('aria-selected', String(active));
    b.tabIndex = active ? 0 : -1;
  });
  main.setAttribute('aria-labelledby', `tab-${tab}`);
  if (!loaded) {
    main.textContent = 'Loading your data. If this stays, check your internet connection and reload.';
    return;
  }
  stale = false;
  VIEWS[tab](main, ctx);
}

/** Redraws after someone else's change, unless that would throw away what is on screen. */
function refresh() {
  const busy = main.querySelector('[data-editing], .confirm-text') || main.querySelector('input[type=file]')?.files.length;
  if (busy) {
    stale = true;
    return;
  }
  const active = main.contains(document.activeElement) ? document.activeElement : null;
  const { id, selectionStart, selectionEnd } = active ?? {};
  render();
  const next = id ? document.getElementById(id) : null;
  if (!next) return;
  next.focus({ preventScroll: true });
  if (typeof selectionStart === 'number') next.setSelectionRange(selectionStart, selectionEnd);
}

function selectTab(name, focus = false) {
  if (!VIEWS[name]) return;
  tab = name;
  if (location.hash !== `#${name}`) history.replaceState(null, '', `#${name}`);
  render();
  window.scrollTo(0, 0);
  if (focus) document.getElementById(`tab-${name}`)?.focus();
}

function wireTabs() {
  const tabs = [...document.querySelectorAll('[role="tab"]')];
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => selectTab(b.dataset.tab));
    b.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      selectTab(tabs[(i + step + tabs.length) % tabs.length].dataset.tab, true);
    });
  });
}

async function start() {
  wireTabs();
  const fromHash = location.hash.slice(1);
  if (VIEWS[fromHash]) tab = fromHash;
  render();
  store.subscribe((next) => {
    data = next;
    if (loaded) refresh();
  }, (err) => showStorageError(err.message));
  main.addEventListener('click', () => setTimeout(() => { if (stale) refresh(); }, 0));
  try {
    data = await store.load();
    loaded = true;
    render();
  } catch (err) {
    showStorageError(err.message);
  }
}

start();
