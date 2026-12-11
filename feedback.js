// Daily feedback screen: form and past entries.
import { h, select, field, button, confirmInline } from './dom.js';
import { FEEDBACK_FIELDS, missingRequired, leadsLoggedOn, newId, todayIso } from './logic.js';

const TEXT_KEYS = ['questions', 'objections', 'adsMentioned', 'suggestion', 'needsHelp'];
const label = (key) => FEEDBACK_FIELDS.find((f) => f.key === key).label;

const freshDraft = () => ({ id: newId(), createdAt: Date.now() });
let draft = freshDraft();

export function renderFeedback(root, ctx) {
  const { settings, feedback } = ctx.data();
  const date = h('input', { id: 'fb-date', name: 'date', type: 'date', value: draft.date ?? todayIso() });
  const brand = select('fb-brand', settings.brands, draft.brand ?? (settings.brands[0] || ''), { blank: 'Choose brand', name: 'brand' });
  const person = select('fb-receptionist', settings.receptionists, draft.receptionist ?? '', { blank: 'Choose receptionist', name: 'receptionist' });
  const logged = h('p', { class: 'computed', 'aria-live': 'polite' });
  const updateLogged = () => {
    const n = leadsLoggedOn(ctx.data().leads, { date: date.value, brand: brand.value, receptionist: person.value });
    logged.textContent = `Leads logged that day: ${n}`;
  };
  const errorBox = h('p', { class: 'errors', role: 'alert', hidden: true });
  const form = h('form', { class: 'feedback-form', novalidate: true },
    errorBox,
    h('div', { class: 'grid' },
      field('Date', date, { required: true }), field('Brand', brand, { required: true }), field('Receptionist', person)),
    logged,
    h('div', { class: 'grid grid--two' }, TEXT_KEYS.map((k) => field(label(k),
      h('textarea', { id: `fb-${k}`, name: k, rows: '3', maxlength: '2000', value: draft[k] || '' })))),
    h('div', { class: 'form-actions' }, button('Save feedback', null, 'primary', 'submit')));
  const keepDraft = () => { draft = { ...draft, ...Object.fromEntries(new FormData(form)) }; };
  form.addEventListener('input', keepDraft);
  form.addEventListener('change', keepDraft);
  form.addEventListener('change', updateLogged);
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(form, errorBox, ctx); });
  updateLogged();

  const sorted = [...feedback].sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);
  root.replaceChildren(
    h('div', { class: 'view-head' }, h('h1', {}, 'Daily feedback')),
    h('p', { class: 'muted' }, 'At the end of each day, write what customers asked and said. This guides the next ads.'),
    form,
    h('h2', {}, 'Past entries'),
    sorted.length ? h('ul', { class: 'rows' }, sorted.map((f) => entryRow(f, ctx))) : h('p', { class: 'empty' }, 'No feedback yet.'),
  );
}

async function submit(form, errorBox, ctx) {
  const fd = new FormData(form);
  const entry = Object.fromEntries(FEEDBACK_FIELDS.map((f) => [f.key, String(fd.get(f.key) ?? '').trim()]));
  const missing = missingRequired(entry, FEEDBACK_FIELDS);
  if (missing.length) {
    errorBox.textContent = `Please fill in: ${missing.map((f) => f.label).join(', ')}.`;
    errorBox.hidden = false;
    return;
  }
  const save = form.querySelector('[type=submit]');
  save.disabled = true;
  const record = { ...entry, id: draft.id, createdAt: draft.createdAt };
  if (await ctx.run(() => ctx.store.saveFeedback(record), 'Feedback saved.')) {
    draft = freshDraft();
    ctx.render();
  }
  save.disabled = false;
}

function entryRow(entry, ctx) {
  const logged = leadsLoggedOn(ctx.data().leads, entry);
  const actions = h('div', { class: 'row-actions' },
    button('Delete', () => confirmInline(actions, 'Delete this entry?', 'Yes, delete', async () => {
      if (await ctx.run(() => ctx.store.deleteFeedback(entry.id), 'Entry deleted.')) ctx.render();
    })));
  const items = TEXT_KEYS.filter((k) => entry[k]).map((k) => h('div', { class: 'pair' }, h('dt', {}, label(k)), h('dd', { class: 'data' }, entry[k])));
  return h('li', { class: 'row row--stack' },
    h('div', { class: 'row-main' },
      h('p', { class: 'row-title data' }, [entry.date, entry.brand, entry.receptionist].filter(Boolean).join(' · ')),
      h('p', { class: 'muted' }, `Leads logged that day: ${logged}`),
      items.length ? h('dl', { class: 'pairs' }, items) : h('p', { class: 'muted' }, 'No notes written.')),
    actions);
}
