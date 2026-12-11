// Tiny DOM helpers. All text goes through text nodes, never innerHTML.

let uid = 0;
export const nextUid = (prefix) => `${prefix}-${++uid}`;

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key === 'value' || key === 'checked') el[key] = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  return el;
}

export function select(id, options, value, { blank = null, name } = {}) {
  const opts = [...options];
  if (value && !opts.includes(value)) opts.push(value);
  const el = h('select', { id, name: name || id },
    blank !== null ? h('option', { value: '' }, blank) : null,
    opts.map((o) => h('option', { value: o }, o)));
  el.value = value ?? '';
  return el;
}

/** A labelled field: label above control, optional hint below. */
export function field(labelText, control, { required = false, hint = '', wide = false } = {}) {
  const hintEl = hint ? h('p', { class: 'hint', id: `${control.id}-hint` }, hint) : null;
  if (hintEl) control.setAttribute('aria-describedby', hintEl.id);
  if (required) control.required = true;
  return h('div', { class: wide ? 'field field--wide' : 'field' },
    h('label', { for: control.id }, labelText, required ? h('span', { class: 'req' }, ' (required)') : null),
    control, hintEl);
}

export function button(text, onclick, variant = 'secondary', type = 'button') {
  return h('button', { type, class: `btn btn--${variant}`, onclick }, text);
}

/** Inline confirmation that replaces `host` content until answered. */
export function confirmInline(host, question, yesText, onYes) {
  const original = [...host.childNodes];
  const restore = () => { host.replaceChildren(...original); original[0]?.focus?.(); };
  const yes = button(yesText, async () => { yes.disabled = true; await onYes(); }, 'danger');
  const no = button('Cancel', restore);
  host.replaceChildren(h('p', { class: 'confirm-text', role: 'alert' }, question), yes, no);
  no.focus();
}

export function download(filename, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
