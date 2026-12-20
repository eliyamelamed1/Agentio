// Formula text to tokens. null means the text cannot be read.
import { ALLOW_DOLLAR } from './config.ts';
import { colNumber, inGrid } from './refs.ts';

export type Token =
  | { type: 'num'; value: number; start: number; end: number }
  | { type: 'str'; value: string; start: number; end: number }
  | { type: 'bool'; value: boolean; start: number; end: number }
  | { type: 'ref'; col: number; row: number; colAbs: boolean; rowAbs: boolean; valid: boolean; start: number; end: number }
  | { type: 'name'; text: string; start: number; end: number }
  | { type: 'func'; name: string; start: number; end: number }
  | { type: 'referr'; start: number; end: number }
  | { type: 'op'; op: string; start: number; end: number }
  | { type: 'lp' | 'rp' | 'comma' | 'colon'; start: number; end: number };

const REF = ALLOW_DOLLAR ? /^(\$?)([A-Za-z]{1,2})(\$?)(\d+)/ : /^()([A-Za-z]{1,2})()(\d+)/;

const WORD = ALLOW_DOLLAR ? /^\$?[A-Za-z_][A-Za-z0-9_.]*(?:\$\d+)?/ : /^[A-Za-z_][A-Za-z0-9_.]*/;

export function tokenize(text: string): Token[] | null {
  const out: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') { i++; continue; }
    const rest = text.slice(i);
    let m: RegExpExecArray | null;
    if ((m = /^(\d+(\.\d*)?|\.\d+)/.exec(rest))) {
      out.push({ type: 'num', value: Number(m[0]), start: i, end: i + m[0].length });
      i += m[0].length;
    } else if (ch === '"') {
      let j = i + 1;
      let s = '';
      for (;;) {
        if (j >= text.length) return null;
        if (text[j] === '"') {
          if (text[j + 1] === '"') { s += '"'; j += 2; continue; }
          break;
        }
        s += text[j++];
      }
      out.push({ type: 'str', value: s, start: i, end: j + 1 });
      i = j + 1;
    } else if ((m = /^#REF(?![A-Za-z0-9_.])/i.exec(rest))) {
      out.push({ type: 'referr', start: i, end: i + 4 });
      i += 4;
    } else if ((m = WORD.exec(rest))) {
      const word = m[0];
      const after = rest.slice(word.length).trimStart();
      const refm = REF.exec(word);
      if (after[0] === '(' && word[0] !== '$') {
        out.push({ type: 'func', name: word.toUpperCase(), start: i, end: i + word.length });
      } else if (refm && refm[0] === word) {
        const col = colNumber(refm[2]);
        const row = Number(refm[4]);
        out.push({ type: 'ref', col, row, colAbs: refm[1] === '$', rowAbs: refm[3] === '$', valid: inGrid(col, row), start: i, end: i + word.length });
      } else if (/^true$/i.test(word)) {
        out.push({ type: 'bool', value: true, start: i, end: i + word.length });
      } else if (/^false$/i.test(word)) {
        out.push({ type: 'bool', value: false, start: i, end: i + word.length });
      } else if (word[0] === '$') {
        return null;
      } else {
        out.push({ type: 'name', text: word, start: i, end: i + word.length });
      }
      i += word.length;
    } else if ((m = /^(<>|<=|>=|[-+*/^&=<>])/.exec(rest))) {
      out.push({ type: 'op', op: m[0], start: i, end: i + m[0].length });
      i += m[0].length;
    } else if (ch === '(') { out.push({ type: 'lp', start: i, end: i + 1 }); i++; }
    else if (ch === ')') { out.push({ type: 'rp', start: i, end: i + 1 }); i++; }
    else if (ch === ',') { out.push({ type: 'comma', start: i, end: i + 1 }); i++; }
    else if (ch === ':') { out.push({ type: 'colon', start: i, end: i + 1 }); i++; }
    else return null;
  }
  return out;
}
