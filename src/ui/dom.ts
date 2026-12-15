// Small DOM helpers. No inline style attributes (CSP style-src 'self'): values go through CSS variables.
type Attrs = Record<string, string | number | boolean | null | undefined | EventListener>;
type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'class') e.className = String(v);
    else if (k === 'text') e.textContent = String(v);
    else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}

export function setVar(e: HTMLElement, name: string, value: string | number) {
  e.style.setProperty(name, String(value));
}

/** Set text only when it changed (keeps layout work low at 60 fps). */
export function text(e: Element, s: string) {
  if (e.textContent !== s) e.textContent = s;
}

export function attr(e: Element, name: string, v: string | null) {
  if (v === null) { if (e.hasAttribute(name)) e.removeAttribute(name); }
  else if (e.getAttribute(name) !== v) e.setAttribute(name, v);
}

export function toggle(e: Element, cls: string, on: boolean) {
  if (e.classList.contains(cls) !== on) e.classList.toggle(cls, on);
}

export function clear(e: Element) {
  while (e.firstChild) e.removeChild(e.firstChild);
}

/**
 * Accessible name of a control whose visible text is short-hand (×4, +0.3/s): a visually hidden
 * first child carries the full sentence, the visible parts are hidden from screen readers.
 * Unlike aria-label this keeps WCAG 2.5.3 (label in name) intact.
 */
export function srLabel(e: Element, s: string) {
  let sr = e.firstElementChild as HTMLElement | null;
  if (!sr || !sr.hasAttribute('data-srl')) {
    sr = h('span', { class: 'sr', 'data-srl': '1' });
    e.prepend(sr);
  }
  for (const c of [...e.children]) if (c !== sr && !c.hasAttribute('aria-hidden')) c.setAttribute('aria-hidden', 'true');
  for (const n of [...e.childNodes]) if (n.nodeType === 3 && n.textContent?.trim()) e.replaceChild(h('span', { 'aria-hidden': 'true', text: n.textContent }), n);
  if (e.hasAttribute('aria-label')) e.removeAttribute('aria-label');
  text(sr, s);
}

/**
 * Accessible name that starts with the button's visible text (WCAG 2.5.3 label in name), then the
 * details only a screen reader needs. Visible parts are separated by space text nodes in the DOM.
 */
export function labelInName(e: Element, details: string) {
  const v = (e.textContent ?? '').replace(/\s+/g, ' ').trim();
  attr(e, 'aria-label', v ? `${v}. ${details}` : details);
}
