// Leads screen: list with filters, and the add or edit form.
import { h, select, field, button, confirmInline } from './dom.js';
import {
  STATUSES, SOURCES, CHANNELS, BOOKINGS, PAYMENTS, YES_NO, REASONS, LEAD_FIELDS,
  newLead, nextAction, filterLeads, sortLeads, missingRequired, parseAmount, mergeEdits, isMissingMetaOrder, needsFixing, formatPeso,
} from './logic.js';

const ui = { query: '', brand: '', status: '', fixOnly: false, editing: null, base: null, last: {} };

export function renderLeads(root, ctx) {
  if (ui.editing) return renderForm(root, ctx);
  const data = ctx.data();
  const list = h('ul', { class: 'rows', 'aria-live': 'polite' });
  const count = h('p', { class: 'muted count' });
  const refreshList = () => fillList(list, count, ctx);
  root.replaceChildren(
    h('div', { class: 'view-head' },
      h('h1', {}, 'Leads'),
      button('Add lead', () => openForm(ctx, null), 'primary')),
    metaNotice(data.leads, () => { ui.fixOnly = true; renderLeads(root, ctx); }),
    filters(data.settings.brands, refreshList),
    count,
    list,
  );
  refreshList();
}

function openForm(ctx, lead) {
  ui.editing = lead ? { ...lead } : newLead({
    brand: ui.last.brand || ctx.data().settings.brands[0] || '',
    receptionist: ui.last.receptionist || '',
  });
  ui.base = { ...ui.editing };
  ctx.render();
  document.getElementById('lead-date')?.focus();
}

function metaNotice(leads, onShow) {
  const missing = leads.filter(isMissingMetaOrder).length;
  const toFix = leads.filter(needsFixing).length;
  if (!toFix) return h('p', { class: 'notice notice--calm' }, 'All leads are complete. Nothing needs fixing.');
  const lines = [];
  if (missing) {
    lines.push(h('p', { class: 'notice-title' },
      `${missing} paid ${missing === 1 ? 'lead has' : 'leads have'} no Meta order yet.`));
    lines.push(h('p', {}, 'The sale does not count in Meta until you create the order in the Meta Business Suite inbox. See the Guide tab for the steps.'));
  } else {
    lines.push(h('p', { class: 'notice-title' }, `${toFix} ${toFix === 1 ? 'lead needs' : 'leads need'} fixing.`));
  }
  return h('div', { class: missing ? 'notice notice--strong' : 'notice', role: 'status' },
    ...lines, button('Show leads that need fixing', onShow));
}

function filters(brands, refresh) {
  const search = h('input', { id: 'lead-search', type: 'search', value: ui.query, placeholder: 'Name, service, ad or note', autocomplete: 'off' });
  search.addEventListener('input', () => { ui.query = search.value; refresh(); });
  const brand = select('lead-brand-filter', brands, ui.brand, { blank: 'All brands' });
  brand.addEventListener('change', () => { ui.brand = brand.value; refresh(); });
  const status = select('lead-status-filter', STATUSES, ui.status, { blank: 'All statuses' });
  status.addEventListener('change', () => { ui.status = status.value; refresh(); });
  const show = select('lead-fix-filter', ['All leads', 'Needs fixing'], ui.fixOnly ? 'Needs fixing' : 'All leads');
  show.addEventListener('change', () => { ui.fixOnly = show.value === 'Needs fixing'; refresh(); });
  return h('div', { class: 'filters' },
    field('Search', search), field('Brand', brand), field('Status', status), field('Show', show));
}

function fillList(list, count, ctx) {
  const all = ctx.data().leads;
  const shown = sortLeads(filterLeads(all, ui));
  count.textContent = `Showing ${shown.length} of ${all.length} ${all.length === 1 ? 'lead' : 'leads'}`;
  if (!shown.length) {
    list.replaceChildren(h('li', { class: 'empty' }, all.length ? 'No leads match these filters.' : 'No leads yet. Press Add lead when a new inquiry comes in.'));
    return;
  }
  list.replaceChildren(...shown.map((lead) => leadRow(lead, ctx)));
}

function leadRow(lead, ctx) {
  const action = nextAction(lead);
  const details = [lead.date, lead.brand, lead.source, lead.status].filter(Boolean).join(' · ');
  const extra = [lead.service, lead.collected ? `Collected ${formatPeso(lead.collected)}` : '', lead.followUp ? `Follow up ${lead.followUp}` : '']
    .filter(Boolean).join(' · ');
  const actions = h('div', { class: 'row-actions' },
    button('Edit', () => openForm(ctx, lead)),
    button('Delete', () => confirmInline(actions, 'Delete this lead?', 'Yes, delete', async () => {
      if (await ctx.run(() => ctx.store.deleteLead(lead.id), 'Lead deleted.')) ctx.render();
    })));
  return h('li', { class: 'row' },
    h('div', { class: 'row-main' },
      h('p', { class: 'row-title data' }, lead.name || 'No name'),
      h('p', { class: 'muted data' }, details),
      extra ? h('p', { class: 'muted data' }, extra) : null),
    h('div', { class: 'row-next' },
      h('p', { class: 'label' }, 'Next action'),
      h('p', { class: action.code === 'ok' ? 'next-ok' : 'next-todo' }, action.code === 'ok' ? 'Nothing to do' : action.text)),
    actions);
}

/* Form */

function control(key, value, ctx) {
  const id = `lead-${key}`;
  const s = ctx.data().settings;
  const lists = {
    brand: [s.brands, 'Choose brand'], receptionist: [s.receptionists, 'Choose receptionist'],
    source: [SOURCES], channel: [CHANNELS], status: [STATUSES], booking: [BOOKINGS],
    metaOrder: [YES_NO], payment: [PAYMENTS], reason: [REASONS, 'No reason'],
  };
  if (lists[key]) return select(id, lists[key][0], value, { blank: lists[key][1] ?? null, name: key });
  const def = LEAD_FIELDS.find((f) => f.key === key);
  if (def.type === 'date') return h('input', { id, name: key, type: 'date', value: value || '' });
  if (def.type === 'money') return h('input', { id, name: key, type: 'text', inputmode: 'decimal', value: value ?? '', placeholder: '0.00', autocomplete: 'off' });
  if (key === 'notes') return h('textarea', { id, name: key, rows: '3', maxlength: String(def.max), value: value || '' });
  return h('input', { id, name: key, type: 'text', maxlength: String(def.max), value: value || '', autocomplete: 'off' });
}

const HINTS = {
  metaOrder: 'Choose Yes only after you press Create order in the Meta Business Suite inbox.',
  collected: 'Money actually received, in pesos.',
  orderAmount: 'The amount on the Meta order, in pesos.',
  reason: 'Only needed when the status is Not converted.',
};

const SECTIONS = [
  ['Inquiry', ['date', 'brand', 'source', 'status', 'name', 'channel', 'ad', 'service', 'receptionist']],
  ['Booking', ['booking', 'bookingDate', 'followUp']],
  ['Sale and Meta order', ['payment', 'collected', 'metaOrder', 'orderAmount']],
  ['If not converted, and notes', ['reason', 'notes']],
];

function readForm(form) {
  const fd = new FormData(form);
  const values = {};
  const errors = [];
  for (const f of LEAD_FIELDS) {
    const raw = String(fd.get(f.key) ?? '');
    if (f.type !== 'money') { values[f.key] = raw.trim(); continue; }
    const parsed = parseAmount(raw);
    if (!parsed.ok) errors.push(`${f.label} must be a number, for example 1500.`);
    values[f.key] = parsed.value;
  }
  missingRequired(values).forEach((f) => errors.unshift(`${f.label} is required.`));
  return { values, errors };
}

function renderForm(root, ctx) {
  const lead = ui.editing;
  const isNew = !ui.base.createdAt;
  const errorBox = h('div', { class: 'errors', role: 'alert', tabindex: '-1', hidden: true });
  const preview = h('p', { class: 'preview', 'aria-live': 'polite' });
  const form = h('form', { class: 'lead-form', novalidate: true, 'data-editing': true },
    errorBox,
    SECTIONS.map(([title, keys]) => h('fieldset', {},
      h('legend', {}, title),
      h('div', { class: keys.length === 4 ? 'grid grid--two' : 'grid' }, keys.map((k) => {
        const def = LEAD_FIELDS.find((f) => f.key === k);
        return field(def.label, control(k, lead[k], ctx), { required: def.required, hint: HINTS[k], wide: k === 'notes' });
      })))),
    preview,
    h('div', { class: 'form-actions' },
      button(isNew ? 'Save lead' : 'Save changes', null, 'primary', 'submit'),
      button('Cancel', () => { ui.editing = null; ctx.render(); })));

  const updatePreview = () => {
    const { values } = readForm(form);
    const a = nextAction(values);
    preview.textContent = a.code === 'ok' ? 'Next action: nothing to do.' : `Next action: ${a.text}.`;
  };
  const keepDraft = () => { ui.editing = { ...ui.editing, ...Object.fromEntries(new FormData(form)) }; };
  form.addEventListener('input', keepDraft);
  form.addEventListener('change', keepDraft);
  form.addEventListener('input', updatePreview);
  form.addEventListener('change', updatePreview);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { values, errors } = readForm(form);
    if (errors.length) return showErrors(errorBox, errors);
    const latest = ctx.data().leads.find((l) => l.id === ui.base.id);
    if (!isNew && !latest) return showErrors(errorBox, ['Someone else deleted this lead. Press Cancel to go back.']);
    const saved = isNew ? { ...ui.base, ...values, createdAt: Date.now() } : mergeEdits(ui.base, latest, values);
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    if (await ctx.run(() => ctx.store.saveLead(saved), isNew ? 'Lead saved.' : 'Changes saved.')) {
      ui.last = { brand: saved.brand, receptionist: saved.receptionist };
      ui.editing = null;
      ctx.render();
    }
    submit.disabled = false;
  });
  root.replaceChildren(h('div', { class: 'view-head' }, h('h1', {}, isNew ? 'New lead' : 'Edit lead')), form);
  updatePreview();
}

function showErrors(box, errors) {
  box.replaceChildren(h('p', { class: 'notice-title' }, 'Please fix these first'), h('ul', {}, errors.map((t) => h('li', {}, t))));
  box.hidden = false;
  box.focus();
}
