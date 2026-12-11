// Dashboard screen: totals, table by lead source, table of reasons.
import { h, select, field } from './dom.js';
import { computeStats, formatPeso, todayIso } from './logic.js';

const ui = { from: null, to: null, brand: '' };

function range() {
  const now = new Date();
  return {
    from: ui.from ?? todayIso(new Date(now.getFullYear(), now.getMonth(), 1)),
    to: ui.to ?? todayIso(now),
    brand: ui.brand,
  };
}

export function renderDashboard(root, ctx) {
  const results = h('div', { 'aria-live': 'polite' });
  const refresh = () => fillResults(results, ctx);
  const from = h('input', { id: 'dash-from', type: 'date', value: range().from });
  const to = h('input', { id: 'dash-to', type: 'date', value: range().to });
  const brand = select('dash-brand', ctx.data().settings.brands, ui.brand, { blank: 'All brands' });
  from.addEventListener('change', () => { ui.from = from.value; refresh(); });
  to.addEventListener('change', () => { ui.to = to.value; refresh(); });
  brand.addEventListener('change', () => { ui.brand = brand.value; refresh(); });
  root.replaceChildren(
    h('div', { class: 'view-head' }, h('h1', {}, 'Dashboard')),
    h('p', { class: 'muted' }, 'Counts use the lead date. Leave a date empty to include everything.'),
    h('div', { class: 'filters filters--three' }, field('From', from), field('To', to), field('Brand', brand)),
    results,
  );
  refresh();
}

function metric(label, value, strong = false) {
  return h('div', { class: strong ? 'metric metric--strong' : 'metric' },
    h('dt', {}, label), h('dd', {}, String(value)));
}

function table(caption, headers, rows, numericFrom = 1) {
  return h('div', { class: 'table-wrap' },
    h('table', {},
      h('caption', {}, caption),
      h('thead', {}, h('tr', {}, headers.map((t, i) => h('th', { scope: 'col', class: i >= numericFrom ? 'num' : null }, t)))),
      h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c, i) => (i === 0
        ? h('th', { scope: 'row' }, c)
        : h('td', { class: i >= numericFrom ? 'num' : null }, String(c)))))))));
}

function fillResults(root, ctx) {
  const { totals: t, bySource, reasons } = computeStats(ctx.data().leads, range());
  const parts = [
    h('dl', { class: 'metrics' },
      metric('Leads', t.leads),
      metric('Converted', t.converted),
      metric('Conversion rate', `${t.rate}%`),
      metric('Bookings', t.bookings),
      metric('Meta orders created', t.metaOrders),
      metric('Meta order value', formatPeso(t.orderValue)),
      metric('Collected sales', formatPeso(t.collected)),
      metric('Paid leads missing a Meta order', t.missingMeta, t.missingMeta > 0)),
  ];
  if (t.missingMeta > 0) {
    parts.push(h('p', { class: 'notice notice--strong' },
      'Some paid sales are not in Meta yet. Open the Leads tab, choose Show: Needs fixing, and create those orders in the Meta Business Suite inbox.'));
  }
  parts.push(bySource.length
    ? table('By lead source', ['Source', 'Leads', 'Converted', 'Rate', 'Bookings', 'Meta orders', 'Collected'],
      bySource.map((r) => [r.source, r.leads, r.converted, `${r.rate}%`, r.bookings, r.metaOrders, formatPeso(r.collected)]))
    : h('p', { class: 'empty' }, 'No leads in this range.'));
  parts.push(reasons.length
    ? table('Why leads did not convert', ['Reason', 'Leads'], reasons.map((r) => [r.reason, r.count]))
    : h('p', { class: 'empty' }, 'No unconverted leads in this range.'));
  root.replaceChildren(...parts);
}
