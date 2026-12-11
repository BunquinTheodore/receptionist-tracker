// Guide and setup screen: how to use, Meta order steps, lists, export and import.
import { h, field, button, download, confirmInline } from './dom.js';
import { LEAD_FIELDS, FEEDBACK_FIELDS, toCsv, toBackup, validateBackup, parseListText, nextAction, leadsLoggedOn, todayIso } from './logic.js';

const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

const DAILY_STEPS = [
  'Open the Leads tab. Press Add lead for every new inquiry. Date, brand, source and status are enough to start.',
  'Update the lead as the chat goes on: status, booking, payment and collected sales.',
  'When a customer pays, create the Meta order right away (steps below), then set Meta order created to Yes and enter the amount.',
  'Before you finish, choose Show: Needs fixing on the Leads tab and clear every item.',
  'Write your Daily feedback: questions, objections, ads mentioned and ideas for marketing.',
  'Check the Dashboard at the end of the day. Everyone using the app sees the same data.',
];

const META_STEPS = [
  'Open the chat with the customer in the Meta Business Suite inbox.',
  'In the panel on the right, find Order status and press Create order.',
  'Pick the product from the catalog, or enter the details by hand. Enter the amount in PHP.',
  'Confirm the amount with the customer in the chat first. Pressing Create order sends them an invoice in Messenger.',
  'Press Create order. Then in this app set Meta order created to Yes and enter the order amount.',
];

export function renderGuide(root, ctx) {
  root.replaceChildren(
    h('div', { class: 'view-head' }, h('h1', {}, 'Guide and setup')),
    h('section', { class: 'block' }, h('h2', {}, 'Every day'), h('ol', { class: 'steps' }, DAILY_STEPS.map((s) => h('li', {}, s)))),
    h('section', { class: 'block' },
      h('h2', {}, 'How to create a Meta order'),
      h('p', {}, 'A sale only counts as a purchase in Meta when you create an order in the Meta Business Suite inbox. Without it, the ads cannot learn who buys.'),
      h('ol', { class: 'steps' }, META_STEPS.map((s) => h('li', {}, s)))),
    listsSection(ctx),
    dataSection(ctx),
  );
}

let listDraft = {};

function listsSection(ctx) {
  const { brands, receptionists } = ctx.data().settings;
  const brandBox = h('textarea', { id: 'set-brands', rows: '5', value: listDraft.brands ?? brands.join('\n') });
  const personBox = h('textarea', { id: 'set-receptionists', rows: '5', value: listDraft.receptionists ?? receptionists.join('\n') });
  const form = h('form', { class: 'lists-form', novalidate: true },
    h('div', { class: 'grid grid--two' },
      field('Brands', brandBox, { hint: 'One brand per line.' }),
      field('Receptionists', personBox, { hint: 'One name per line.' })),
    h('div', { class: 'form-actions' }, button('Save lists', null, 'primary', 'submit')));
  form.addEventListener('input', () => { listDraft = { brands: brandBox.value, receptionists: personBox.value }; });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const lists = { brands: parseListText(brandBox.value), receptionists: parseListText(personBox.value) };
    if (!lists.brands.length) return ctx.notify('Add at least one brand.', 'error');
    if (await ctx.run(() => ctx.store.saveLists(lists), 'Lists saved.')) {
      listDraft = {};
      ctx.render();
    }
  });
  return h('section', { class: 'block' }, h('h2', {}, 'Brands and receptionists'), form);
}

function exportCsv(ctx, kind) {
  const { leads, feedback } = ctx.data();
  const stamp = todayIso();
  if (kind === 'leads') {
    const csv = toCsv(LEAD_FIELDS, leads, [{ label: 'Next action', get: (l) => nextAction(l).text }]);
    download(`leads-${stamp}.csv`, `﻿${csv}`, 'text/csv;charset=utf-8');
  } else {
    const csv = toCsv(FEEDBACK_FIELDS, feedback, [{ label: 'Leads logged that day', get: (f) => leadsLoggedOn(leads, f) }]);
    download(`daily-feedback-${stamp}.csv`, `﻿${csv}`, 'text/csv;charset=utf-8');
  }
}

function dataSection(ctx) {
  const file = h('input', { id: 'import-file', type: 'file', accept: '.json,application/json' });
  const importArea = h('div', { class: 'row-actions' }, button('Import backup', () => startImport(file, importArea, ctx)));
  return h('section', { class: 'block' },
    h('h2', {}, 'Save and share your data'),
    h('p', { class: 'notice notice--strong' },
      'Testing version with no sign in. Anyone with the link can see and change this data, so enter made up leads only.'),
    h('div', { class: 'button-row' },
      button('Export leads (CSV)', () => exportCsv(ctx, 'leads')),
      button('Export feedback (CSV)', () => exportCsv(ctx, 'feedback')),
      button('Export backup (JSON)', () => download(`receptionist-tracker-backup-${todayIso()}.json`, JSON.stringify(toBackup(ctx.data()), null, 2), 'application/json'))),
    h('h3', {}, 'Import a backup'),
    h('p', { class: 'muted' }, 'Importing replaces all leads, feedback and lists for everyone with the ones in the file.'),
    field('Backup file', file),
    importArea);
}

async function startImport(fileInput, host, ctx) {
  const f = fileInput.files?.[0];
  if (!f) return ctx.notify('Choose a backup file first.', 'error');
  if (f.size > MAX_IMPORT_BYTES) return ctx.notify('That file is too large to be a backup.', 'error');
  let result;
  try {
    result = validateBackup(JSON.parse(await f.text()));
  } catch {
    return ctx.notify('That file could not be read. Choose a .json backup made by this app.', 'error');
  }
  if (!result.ok) return ctx.notify(result.error, 'error');
  const { leads, feedback } = result.data;
  confirmInline(host, `Replace everything with ${leads.length} leads and ${feedback.length} feedback entries?`, 'Yes, replace', async () => {
    const data = { ...result.data, settings: result.data.settings.brands.length ? result.data.settings : ctx.data().settings };
    if (await ctx.run(() => ctx.store.replaceAll(data), 'Backup imported.')) ctx.render();
  });
}
