// CSV records with the line each starts on. Quotes, "" escapes, line breaks inside quotes, \n or \r\n.

export type CsvRecord = { line: number; fields: string[] };

export function parseCsv(text: string): CsvRecord[] {
  const out: CsvRecord[] = [];
  let fields: string[] = [];
  let field = '';
  let quoted = false;
  let line = 1;
  let start = 1;
  let any = false;
  const endRecord = () => {
    fields.push(field);
    if (any || fields.length > 1 || field !== '') out.push({ line: start, fields });
    fields = [];
    field = '';
    any = false;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else { if (ch === '\n') line++; field += ch; }
      continue;
    }
    if (ch === '"') { quoted = true; any = true; }
    else if (ch === ',') { fields.push(field); field = ''; any = true; }
    else if (ch === '\r' && text[i + 1] === '\n') continue;
    else if (ch === '\n') { endRecord(); line++; start = line; }
    else field += ch;
  }
  endRecord();
  return out;
}
