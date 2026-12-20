// Moving the references in a formula's text, leaving every other character as it is.
import { type Token, tokenize } from './lex.ts';
import { colName } from './refs.ts';

type RefToken = Extract<Token, { type: 'ref' }>;
export type Move = (t: RefToken) => { col: number; row: number } | null;

const text = (t: RefToken, col: number, row: number) => `${t.colAbs ? '$' : ''}${colName(col)}${t.rowAbs ? '$' : ''}${row}`;

/** `formula` starts with `=`. A reference that `move` sends out of the grid becomes `#REF`, a range with such an end becomes `#REF` whole. */
export function rewrite(formula: string, move: Move): string {
  const toks = tokenize(formula.slice(1));
  if (!toks) return formula;
  const edits: { start: number; end: number; to: string }[] = [];
  for (let i = 0; i < toks.length; i++) {
    const a = toks[i];
    if (a.type !== 'ref') continue;
    const colon = toks[i + 1]?.type === 'colon' ? toks[i + 2] : undefined;
    if (colon && colon.type === 'ref') {
      i += 2;
      if (!a.valid || !colon.valid) continue;
      const x = move(a);
      const y = move(colon);
      if (!x || !y) edits.push({ start: a.start, end: colon.end, to: '#REF' });
      else { edits.push({ start: a.start, end: a.end, to: text(a, x.col, x.row) }, { start: colon.start, end: colon.end, to: text(colon, y.col, y.row) }); }
    } else if (a.valid) {
      const x = move(a);
      edits.push({ start: a.start, end: a.end, to: x ? text(a, x.col, x.row) : '#REF' });
    }
  }
  let out = formula.slice(1);
  for (const e of edits.sort((p, q) => q.start - p.start)) out = out.slice(0, e.start) + e.to + out.slice(e.end);
  return `=${out}`;
}
