// A tiny XML reader: enough for MusicXML (elements, attributes, text, entities, CDATA). It needs no DOM, so the
// importer runs the same in the browser, in a worker and in unit tests.
export interface XEl { name: string; attrs: Record<string, string>; kids: XEl[]; text: string }

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unent = (s: string) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENT[e] ?? m);

export function parseXml(src: string): XEl {
  const root: XEl = { name: '#root', attrs: {}, kids: [], text: '' };
  const stack: XEl[] = [root];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const lt = src.indexOf('<', i);
    if (lt < 0) { stack[stack.length - 1].text += unent(src.slice(i)); break; }
    if (lt > i) stack[stack.length - 1].text += unent(src.slice(i, lt));
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); if (e < 0) throw new Error('unclosed comment'); i = e + 3; continue; }
    if (src.startsWith('<![CDATA[', lt)) { const e = src.indexOf(']]>', lt); if (e < 0) throw new Error('unclosed CDATA'); stack[stack.length - 1].text += src.slice(lt + 9, e); i = e + 3; continue; }
    if (src.startsWith('<?', lt)) { const e = src.indexOf('?>', lt); if (e < 0) throw new Error('unclosed declaration'); i = e + 2; continue; }
    if (src.startsWith('<!', lt)) {
      // DOCTYPE, possibly with an internal subset in [ ]
      let j = lt + 2, depth = 0;
      for (; j < n; j++) { const c = src[j]; if (c === '[') depth++; else if (c === ']') depth--; else if (c === '>' && depth <= 0) break; }
      i = j + 1; continue;
    }
    const gt = findTagEnd(src, lt);
    if (gt < 0) throw new Error('unclosed tag');
    const body = src.slice(lt + 1, gt);
    if (body[0] === '/') {
      const name = body.slice(1).trim();
      // pop to the matching element (tolerates small mistakes)
      for (let k = stack.length - 1; k > 0; k--) if (stack[k].name === name) { stack.length = k; break; }
      i = gt + 1; continue;
    }
    const self = body.endsWith('/');
    const inner = self ? body.slice(0, -1) : body;
    const m = /^([^\s/>]+)/.exec(inner);
    if (!m) throw new Error('bad tag');
    const el: XEl = { name: m[1], attrs: {}, kids: [], text: '' };
    const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g; let a: RegExpExecArray | null;
    const rest = inner.slice(m[1].length);
    while ((a = re.exec(rest))) el.attrs[a[1]] = unent(a[3] ?? a[4] ?? '');
    stack[stack.length - 1].kids.push(el);
    if (!self) stack.push(el);
    i = gt + 1;
  }
  if (stack.length > 1) throw new Error('unclosed element <' + stack[stack.length - 1].name + '>');
  return root;
}
function findTagEnd(src: string, from: number): number {
  let q = '';
  for (let j = from + 1; j < src.length; j++) {
    const c = src[j];
    if (q) { if (c === q) q = ''; } else if (c === '"' || c === "'") q = c; else if (c === '>') return j;
  }
  return -1;
}
/** First child with this name (or a path a/b/c). */
export function kid(e: XEl | undefined, path: string): XEl | undefined {
  let cur = e;
  for (const p of path.split('/')) { if (!cur) return undefined; cur = cur.kids.find((k) => k.name === p); }
  return cur;
}
export const kids = (e: XEl | undefined, name: string) => (e ? e.kids.filter((k) => k.name === name) : []);
export const txt = (e: XEl | undefined, path?: string) => ((path ? kid(e, path) : e)?.text ?? '').trim();
export const numAt = (e: XEl | undefined, path: string, d = 0) => { const t = txt(e, path); const v = parseFloat(t); return t && Number.isFinite(v) ? v : d; };
/** Every descendant with this name, depth first. */
export function find(e: XEl, name: string, out: XEl[] = []): XEl[] { for (const k of e.kids) { if (k.name === name) out.push(k); find(k, name, out); } return out; }
