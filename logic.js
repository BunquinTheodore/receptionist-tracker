// Pure logic: field definitions, next action rules, stats, CSV and backup validation.
// No DOM and no storage here so it can be tested with `node --test`.

export const APP_ID = 'receptionist-tracker';
export const BACKUP_VERSION = 1;

export const SOURCES = ['Facebook ad', 'Instagram ad', 'Facebook page', 'Instagram page', 'TikTok', 'Referral', 'Walk in', 'Other'];
export const CHANNELS = ['Messenger', 'Instagram', 'WhatsApp', 'Call', 'Text', 'In person'];
export const STATUSES = ['New', 'Replied', 'Follow up', 'Converted', 'Not converted'];
export const BOOKINGS = ['Not booked', 'Booked', 'Confirmed', 'Showed up', 'No show', 'Cancelled'];
export const BOOKED = ['Booked', 'Confirmed', 'Showed up'];
export const PAYMENTS = ['Unpaid', 'Partial', 'Paid', 'Refunded'];
export const PAID = ['Paid', 'Partial'];
export const YES_NO = ['No', 'Yes'];
export const REASONS = ['Price', 'No reply', 'Schedule not available', 'Location too far', 'Still deciding', 'Wants more information', 'Chose another provider', 'Not qualified', 'Spam or wrong inquiry', 'Other'];

export const LEAD_FIELDS = [
  { key: 'date', label: 'Lead date', type: 'date', required: true },
  { key: 'brand', label: 'Brand', type: 'text', max: 80, required: true },
  { key: 'name', label: 'Lead name', type: 'text', max: 120 },
  { key: 'source', label: 'Lead source', type: 'enum', options: SOURCES, required: true },
  { key: 'ad', label: 'Ad or post', type: 'text', max: 200 },
  { key: 'channel', label: 'Channel', type: 'enum', options: CHANNELS },
  { key: 'service', label: 'Service inquired', type: 'text', max: 200 },
  { key: 'receptionist', label: 'Receptionist', type: 'text', max: 80 },
  { key: 'status', label: 'Inquiry status', type: 'enum', options: STATUSES, required: true },
  { key: 'booking', label: 'Booking status', type: 'enum', options: BOOKINGS },
  { key: 'bookingDate', label: 'Booking date', type: 'date' },
  { key: 'metaOrder', label: 'Meta order created', type: 'enum', options: YES_NO },
  { key: 'orderAmount', label: 'Order amount (PHP)', type: 'money' },
  { key: 'payment', label: 'Payment status', type: 'enum', options: PAYMENTS },
  { key: 'collected', label: 'Collected sales (PHP)', type: 'money' },
  { key: 'reason', label: 'Reason not converted', type: 'enum', options: REASONS },
  { key: 'followUp', label: 'Next follow up', type: 'date' },
  { key: 'notes', label: 'Notes', type: 'text', max: 2000 },
];

export const FEEDBACK_FIELDS = [
  { key: 'date', label: 'Date', type: 'date', required: true },
  { key: 'brand', label: 'Brand', type: 'text', max: 80, required: true },
  { key: 'receptionist', label: 'Receptionist', type: 'text', max: 80 },
  { key: 'questions', label: 'Common questions', type: 'text', max: 2000 },
  { key: 'objections', label: 'Objections heard', type: 'text', max: 2000 },
  { key: 'adsMentioned', label: 'Ads or offers mentioned', type: 'text', max: 2000 },
  { key: 'suggestion', label: 'Suggestion for marketing', type: 'text', max: 2000 },
  { key: 'needsHelp', label: 'Needs help with', type: 'text', max: 2000 },
];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_RECORDS = 50000;
const MAX_LIST = 100;

export function todayIso(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** Parses a peso amount. Blank gives null. Returns { ok, value }. */
export function parseAmount(input) {
  if (input === null || input === undefined) return { ok: true, value: null };
  const text = String(input).replace(/[,\s₱]/g, '').replace(/^PHP/i, '');
  if (text === '') return { ok: true, value: null };
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0 || n > 1e10) return { ok: false, value: null };
  return { ok: true, value: Math.round(n * 100) / 100 };
}

const amount = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : 0);

export function newLead(defaults = {}) {
  return {
    id: newId(), date: todayIso(), brand: '', name: '', source: 'Facebook ad', ad: '', channel: 'Messenger',
    service: '', receptionist: '', status: 'New', booking: 'Not booked', bookingDate: '', metaOrder: 'No',
    orderAmount: null, payment: 'Unpaid', collected: null, reason: '', followUp: '', notes: '',
    ...defaults,
  };
}

export function missingRequired(record, fields = LEAD_FIELDS) {
  return fields.filter((f) => f.required && !String(record[f.key] ?? '').trim());
}

export function joinWords(words) {
  if (words.length <= 1) return words.join('');
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/** Next action for a lead. First matching rule wins. */
export function nextAction(lead) {
  const missing = missingRequired(lead);
  if (missing.length) {
    return { code: 'missing', text: `Fill in ${joinWords(missing.map((f) => f.label.toLowerCase()))}` };
  }
  const collected = lead.payment === 'Refunded' ? 0 : amount(lead.collected);
  if (PAID.includes(lead.payment) && !(collected > 0)) return { code: 'collected', text: 'Add collected sales' };
  if (collected > 0 && lead.metaOrder !== 'Yes') return { code: 'meta', text: 'Create Meta order' };
  if (lead.metaOrder === 'Yes' && !(amount(lead.orderAmount) > 0)) return { code: 'amount', text: 'Add Meta order amount' };
  if (lead.status === 'Not converted' && !lead.reason) return { code: 'reason', text: 'Add reason not converted' };
  return { code: 'ok', text: 'OK' };
}

export const needsFixing = (lead) => nextAction(lead).code !== 'ok';
export const isMissingMetaOrder = (lead) => nextAction(lead).code === 'meta';

export function filterLeads(leads, { query = '', brand = '', status = '', fixOnly = false } = {}) {
  const q = query.trim().toLowerCase();
  return leads.filter((l) => {
    if (brand && l.brand !== brand) return false;
    if (status && l.status !== status) return false;
    if (fixOnly && !needsFixing(l)) return false;
    if (!q) return true;
    return ['name', 'brand', 'service', 'ad', 'notes', 'receptionist', 'source']
      .some((k) => String(l[k] ?? '').toLowerCase().includes(q));
  });
}

export function sortLeads(leads) {
  return [...leads].sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function inRange(date, from, to) {
  if (!date) return !from && !to;
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

export function percent(part, whole) {
  return whole ? Math.round((part / whole) * 1000) / 10 : 0;
}

function countBy(leads) {
  const converted = leads.filter((l) => l.status === 'Converted').length;
  return {
    leads: leads.length,
    converted,
    rate: percent(converted, leads.length),
    bookings: leads.filter((l) => BOOKED.includes(l.booking)).length,
    metaOrders: leads.filter((l) => l.metaOrder === 'Yes').length,
    orderValue: leads.reduce((s, l) => s + (l.metaOrder === 'Yes' ? amount(l.orderAmount) : 0), 0),
    collected: leads.reduce((s, l) => s + (l.payment === 'Refunded' ? 0 : amount(l.collected)), 0),
    missingMeta: leads.filter(isMissingMetaOrder).length,
  };
}

export function computeStats(allLeads, { from = '', to = '', brand = '' } = {}) {
  const leads = allLeads.filter((l) => inRange(l.date, from, to) && (!brand || l.brand === brand));
  const bySource = SOURCES
    .map((source) => ({ source, ...countBy(leads.filter((l) => l.source === source)) }))
    .filter((row) => row.leads > 0);
  const lost = leads.filter((l) => l.status === 'Not converted');
  const reasons = [...REASONS, '']
    .map((reason) => ({ reason: reason || 'No reason given', count: lost.filter((l) => (l.reason || '') === reason).length }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count);
  return { totals: countBy(leads), bySource, reasons, notConverted: lost.length };
}

export function leadsLoggedOn(leads, { date, brand = '', receptionist = '' }) {
  return leads.filter((l) => l.date === date && (!brand || l.brand === brand) && (!receptionist || l.receptionist === receptionist)).length;
}

export function formatPeso(n) {
  const v = amount(n);
  return `₱${v.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/* Immutable list helpers */
export function upsertById(list, item) {
  const exists = list.some((x) => x.id === item.id);
  return exists ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
}
export const removeById = (list, id) => list.filter((x) => x.id !== id);

/** Applies only the fields this person changed on top of the latest saved record. */
export function mergeEdits(base, latest, values) {
  const changed = Object.entries(values).filter(([k, v]) => String(v ?? '') !== String(base[k] ?? ''));
  return { ...latest, ...Object.fromEntries(changed) };
}

/* CSV */
export function csvCell(value) {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(fields, records, extra = []) {
  const header = [...fields.map((f) => f.label), ...extra.map((e) => e.label)];
  const rows = records.map((r) => [...fields.map((f) => r[f.key]), ...extra.map((e) => e.get(r))]);
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}

/* Sanitising and backup validation */
function cleanValue(field, raw) {
  if (field.type === 'date') return typeof raw === 'string' && DATE_RE.test(raw) ? raw : '';
  if (field.type === 'money') {
    const r = parseAmount(raw);
    return r.ok ? r.value : null;
  }
  if (field.type === 'enum') return field.options.includes(raw) ? raw : '';
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw).trim().slice(0, field.max || 200);
}

export function sanitizeRecord(raw, fields) {
  const out = {};
  for (const f of fields) out[f.key] = cleanValue(f, raw[f.key]);
  out.id = typeof raw.id === 'string' && ID_RE.test(raw.id) ? raw.id : newId();
  out.createdAt = Number.isFinite(raw.createdAt) ? raw.createdAt : Date.now();
  out.updatedAt = Number.isFinite(raw.updatedAt) ? raw.updatedAt : out.createdAt;
  return out;
}

export function sanitizeList(list) {
  if (!Array.isArray(list)) return [];
  const clean = list.filter((x) => typeof x === 'string').map((x) => x.trim().slice(0, 80)).filter(Boolean);
  return [...new Set(clean)].slice(0, MAX_LIST);
}

export function parseListText(text) {
  return sanitizeList(String(text).split(/\r?\n/));
}

export const DEFAULT_SETTINGS = Object.freeze({
  brands: ['Brand A', 'Brand B'],
  receptionists: ['Receptionist 1', 'Receptionist 2'],
});

export function emptyData() {
  return { leads: [], feedback: [], settings: { brands: [...DEFAULT_SETTINGS.brands], receptionists: [...DEFAULT_SETTINGS.receptionists] } };
}

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/** Validates a parsed backup object. Returns { ok, data } or { ok: false, error }. */
export function validateBackup(obj) {
  if (!isObject(obj)) return { ok: false, error: 'The file is not a Receptionist Tracker backup.' };
  if (obj.app !== APP_ID) return { ok: false, error: 'The file is not a Receptionist Tracker backup.' };
  if (!Array.isArray(obj.leads) || !Array.isArray(obj.feedback)) return { ok: false, error: 'The backup is missing leads or feedback.' };
  if (obj.leads.length > MAX_RECORDS || obj.feedback.length > MAX_RECORDS) return { ok: false, error: 'The backup is too large.' };
  const settings = isObject(obj.settings) ? obj.settings : {};
  return {
    ok: true,
    data: {
      leads: obj.leads.filter(isObject).map((r) => sanitizeRecord(r, LEAD_FIELDS)),
      feedback: obj.feedback.filter(isObject).map((r) => sanitizeRecord(r, FEEDBACK_FIELDS)),
      settings: { brands: sanitizeList(settings.brands), receptionists: sanitizeList(settings.receptionists) },
    },
  };
}

export function toBackup(data, now = new Date()) {
  return { app: APP_ID, version: BACKUP_VERSION, exportedAt: now.toISOString(), ...data };
}
