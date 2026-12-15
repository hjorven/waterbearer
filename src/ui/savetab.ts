// Save tab (8.5): export as text and file, import with preview, protect save, new game.
import { duration, t } from '../i18n';
import { h } from './dom';

export type ImportCheck = { ok: true; preview: string; apply(): void } | { ok: false; msg: string };

export interface SaveCtx {
  exportText(): string;
  exportFile(): void;
  exported(): void;
  checkImport(text: string): ImportCheck;
  protect(): Promise<boolean>;
  newGame(): void;
  backupDot(): boolean;
  /** Time of the last successful save (ms) or null. */
  lastSaved(): number | null;
  /** Save right away; true if it worked. */
  saveNow(): boolean;
}

export function saveTab(ctx: SaveCtx) {
  const box = h('div');
  // last save and "Save now" (trust: the player sees that the game keeps their progress)
  const when = h('p', { class: 'saved', role: 'status' });
  const now = h('button', { class: 'btn', type: 'button', text: t('save.saveNow') });
  const showWhen = () => {
    const at = ctx.lastSaved();
    const s = at === null ? -1 : Math.max(0, (Date.now() - at) / 1000);
    when.textContent = s < 0 ? t('save.notSaved') : s < 2 ? t('save.justSaved') : t('save.lastSaved', { t: duration(s) });
  };
  now.addEventListener('click', () => { ctx.saveNow(); showWhen(); });
  showWhen();
  const timer = window.setInterval(() => { if (!box.isConnected) { window.clearInterval(timer); return; } showWhen(); }, 1000);
  box.append(h('div', { class: 'acts savenow' }, now, when), h('p', { class: 'soft', text: t('save.autosave') }));
  if (ctx.backupDot()) box.append(h('p', { text: t('save.backupHint') }));
  const code = h('textarea', { readonly: true, 'aria-label': t('save.code'), rows: '4' }) as HTMLTextAreaElement;
  code.value = ctx.exportText();
  const msg = h('p', { class: 'msg', role: 'status' });
  const copy = h('button', { class: 'btn', type: 'button', text: t('save.copy') });
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(code.value);
      msg.textContent = t('save.copied');
      ctx.exported();
    } catch {
      code.select();
      msg.textContent = t('save.copyFailed');
    }
  });
  const file = h('button', { class: 'btn', type: 'button', text: t('save.file') });
  file.addEventListener('click', () => { ctx.exportFile(); ctx.exported(); });
  box.append(h('h3', { text: t('save.code') }), code, h('div', { class: 'acts' }, copy, file), msg);

  const inp = h('textarea', { 'aria-label': t('save.importLabel'), placeholder: t('save.importLabel'), rows: '3', class: 'imp' }) as HTMLTextAreaElement;
  const fileIn = h('input', { type: 'file', accept: '.json,application/json,text/plain', class: 'sr', id: 'imp-file' }) as HTMLInputElement;
  const fileLbl = h('label', { class: 'btn', for: 'imp-file', text: t('save.importFile') });
  const check = h('button', { class: 'btn', type: 'button', text: t('save.check') });
  const imsg = h('p', { class: 'msg', role: 'status' });
  const replace = h('button', { class: 'btn primary', type: 'button', hidden: true, text: t('save.replace') });
  let pending: (() => void) | null = null;
  const run = (text: string) => {
    const r = ctx.checkImport(text);
    if (r.ok) {
      imsg.textContent = r.preview;
      pending = r.apply;
      replace.hidden = false;
    } else {
      imsg.textContent = r.msg;
      pending = null;
      replace.hidden = true;
    }
  };
  check.addEventListener('click', () => run(inp.value));
  fileIn.addEventListener('change', async () => {
    const f = fileIn.files?.[0];
    if (f) run(await f.text());
  });
  replace.addEventListener('click', () => pending?.());
  box.append(h('h3', { text: t('save.import') }), inp, h('div', { class: 'acts' }, check, fileLbl, fileIn), imsg, replace);

  const pmsg = h('p', { class: 'msg', role: 'status' });
  const protect = h('button', { class: 'btn', type: 'button', text: t('save.protect') });
  protect.addEventListener('click', async () => {
    pmsg.textContent = (await ctx.protect()) ? t('save.protected') : t('save.notProtected');
  });
  box.append(h('h3', { text: t('save.protect') }), h('div', { class: 'acts' }, protect), pmsg);

  const ng = h('button', { class: 'btn', type: 'button', text: t('save.newGame') });
  const ngMsg = h('p', { class: 'msg', hidden: true, text: t('save.newGameConfirm') });
  const ng2 = h('button', { class: 'btn primary', type: 'button', hidden: true, text: t('save.newGameConfirm2') });
  const cancel = h('button', { class: 'btn', type: 'button', hidden: true, text: t('save.cancel') });
  ng.addEventListener('click', () => { ngMsg.hidden = false; ng2.hidden = false; cancel.hidden = false; ng.hidden = true; });
  cancel.addEventListener('click', () => { ngMsg.hidden = true; ng2.hidden = true; cancel.hidden = true; ng.hidden = false; });
  ng2.addEventListener('click', () => ctx.newGame());
  box.append(h('h3', { text: t('save.newGame') }), ngMsg, h('div', { class: 'acts' }, ng, ng2, cancel));
  return box;
}
