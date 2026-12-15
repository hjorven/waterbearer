// Export as text "WB1." + base64url(JSON) or as a file; import with preview (design 8.5).
import type { Game } from '../core/state';
import { parse, serialize, type ParseResult } from './storage';

export const PREFIX = 'WB1.';

function b64urlEncode(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(s: string): string {
  const b = s.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b.length % 4 ? '='.repeat(4 - (b.length % 4)) : '';
  const bin = atob(b + pad);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function exportText(g: Game): string {
  return PREFIX + b64urlEncode(serialize(g));
}

export function exportFileName(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `waterbearer-save-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

export function exportFile(g: Game): string {
  return serialize(g);
}

/** Accepts the text code or the JSON of a file. */
export function importText(text: string): ParseResult {
  const s = text.trim();
  if (!s) return { ok: false, reason: 'empty' };
  if (s.startsWith('{')) return parse(s);
  if (!s.startsWith(PREFIX)) return { ok: false, reason: 'corrupt' };
  let json: string;
  try {
    json = b64urlDecode(s.slice(PREFIX.length).replace(/\s+/g, ''));
  } catch {
    return { ok: false, reason: 'corrupt' };
  }
  return parse(json);
}

export function preview(g: Game): { town: number; knowledge: number } {
  return { town: g.city.nr, knowledge: g.meta.knowledge };
}
