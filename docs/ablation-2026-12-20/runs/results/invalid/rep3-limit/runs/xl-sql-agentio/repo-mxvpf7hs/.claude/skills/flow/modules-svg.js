'use strict';
// The repo's modules, drawn one way for every page. modules.json (at the project root, or paths.modules in agentio.config.json) lists
// one box per top folder with what it does, when it runs and what is inside, the arrows between them, and the happy path of one task.
// build-page.js draws it as .flow/overview.html (two pictures, a popover per box) every time it builds the plan or the explain page,
// and as the small "What we change" picture on those pages: boxes the plan touches are marked + (new) or ~ (changed).
// Static SVG strings on purpose: the pictures read without a script and can be checked without a browser.
const fs = require('fs'); const path = require('path'); const cp = require('child_process');

const BOX = { w: 150, h: 56 }; const STEP = { w: 140, gap: 40, y: 42 };
const LIM = { frame: 60, name: 18, sub: 22, what: 260, when: 160, inside: 6, insideName: 60, insideText: 160, label: 24, boxes: 24, steps: 8, done: 12 };
const ID = /^[A-Za-z0-9_.-]{1,24}$/;
const PATH_D = /^M[\d.\s,-]+(?:[LHV][\d.\s,-]+)*$/; // absolute M, L, H, V only: the label is placed from the points
const str = (v) => typeof v === 'string' && v.trim().length > 0;
const num = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fwd = (p) => String(p).replace(/\\/g, '/');

/** The modules file of a project: paths.modules of its agentio.config.json, else modules.json at its root. */
function modulesFile(dir) {
  let rel = 'modules.json';
  try { const c = JSON.parse(fs.readFileSync(path.join(dir, 'agentio.config.json'), 'utf8')); if (c && c.paths && str(c.paths.modules)) rel = c.paths.modules.trim(); } catch (e) { /* no config: the default */ }
  return path.resolve(dir, rel);
}
/** { file, data, error }: data null when the file is missing (error null) or not JSON (error set). */
function readModules(dir) {
  const file = modulesFile(dir);
  if (!fs.existsSync(file)) return { file, data: null, error: null };
  try { return { file, data: JSON.parse(fs.readFileSync(file, 'utf8')), error: null }; } catch (e) { return { file, data: null, error: e.message }; }
}
/** The folder a box stands for: its "folder", else its name ("docs/decisions/" → docs/decisions). Outside boxes have none. */
const boxPath = (b) => fwd(String((b && (b.folder || b.name)) || '').trim()).replace(/^\.\//, '').replace(/\/+$/, '');

/** The project's top folders that need a box: those git knows (tracked, or new and not ignored), without dot-folders and node_modules;
 *  also for a project inside a bigger repo (git lists paths relative to the project). No git: the folders on disk, build output aside. */
const BUILD = new Set(['node_modules', 'dist', 'build', 'out', 'coverage', 'target', 'tmp', 'temp']);
function topFolders(dir) {
  const keep = (n) => str(n) && !n.startsWith('.') && n !== 'node_modules' && fs.existsSync(path.join(dir, n));
  const git = (args) => { try { const r = cp.spawnSync('git', args, { cwd: dir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }); return r.status === 0 ? r.stdout : null; } catch (e) { return null; } };
  if ((git(['rev-parse', '--is-inside-work-tree']) || '').trim() === 'true') {
    const out = git(['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '.']);
    if (out !== null) return [...new Set(out.split('\0').filter((f) => f.includes('/')).map((f) => f.split('/')[0]))].filter(keep).sort();
  }
  return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && keep(e.name) && !BUILD.has(e.name)).map((e) => e.name).sort();
}

/** What is wrong with the shape of modules.json (no disk access). */
function shapeProblems(m) {
  const p = [];
  if (!m || typeof m !== 'object' || Array.isArray(m)) return ['modules.json is not a JSON object: { "frame", "boxes", "edges", "path" }'];
  if (!str(m.frame) || m.frame.length > LIM.frame) p.push('frame is missing: the repo\'s name, shown on the dashed frame (up to ' + LIM.frame + ' characters)');
  const seen = new Set();
  const card = (x, n) => {
    if (!ID.test(String(x.id || ''))) p.push(n + ': id must be letters, digits, ., - or _ (up to 24)');
    else if (seen.has(x.id)) p.push(n + ': id "' + x.id + '" is used twice'); seen.add(x.id);
    if (!str(x.name) || x.name.length > LIM.name) p.push(n + ': name is missing or over ' + LIM.name + ' characters');
    if (!str(x.sub) || x.sub.length > LIM.sub) p.push(n + ': sub is missing or over ' + LIM.sub + ' characters (the line under the name)');
    if (!str(x.what) || x.what.length > LIM.what) p.push(n + ': what is missing or over ' + LIM.what + ' characters (the popover\'s "What it does")');
    if (!str(x.when) || x.when.length > LIM.when) p.push(n + ': when is missing or over ' + LIM.when + ' characters (the popover\'s "When")');
    const ins = x.inside;
    if (!Array.isArray(ins) || ins.length > LIM.inside || ins.some((r) => !Array.isArray(r) || r.length !== 2 || !str(r[0]) || !str(r[1]) || r[0].length > LIM.insideName || r[1].length > LIM.insideText)) p.push(n + ': inside must be up to ' + LIM.inside + ' rows [name, text] (an empty list is fine)');
  };
  const boxes = m.boxes;
  if (!Array.isArray(boxes) || !boxes.length) p.push('boxes is missing: one box per top folder of the repo: { "id", "name", "sub", "x", "y", "what", "when", "inside" }');
  else {
    if (boxes.length > LIM.boxes) p.push('boxes: ' + boxes.length + ', limit ' + LIM.boxes);
    boxes.forEach((b, i) => {
      const n = 'box ' + (b && str(b.id) ? b.id : i + 1);
      if (!b || typeof b !== 'object') return p.push(n + ': is not an object');
      card(b, n);
      if (!num(b.x) || !num(b.y)) p.push(n + ': x and y must be numbers from 0 (the top-left corner in the picture)');
      if (b.folder !== undefined && !str(b.folder)) p.push(n + ': folder must be a path when given');
    });
  }
  const ids = new Set(Array.isArray(boxes) ? boxes.filter((b) => b && str(b.id)).map((b) => b.id) : []);
  if (m.edges !== undefined && !Array.isArray(m.edges)) p.push('edges must be a list');
  else (m.edges || []).forEach((e, i) => {
    const n = 'edge ' + (i + 1);
    if (!e || !ids.has(e.from) || !ids.has(e.to)) return p.push(n + ': from and to must be ids of boxes');
    if (e.label !== undefined && (typeof e.label !== 'string' || e.label.length > LIM.label)) p.push(n + ': label must be text up to ' + LIM.label + ' characters');
    if (e.path !== undefined && !(typeof e.path === 'string' && PATH_D.test(e.path.trim()))) p.push(n + ': path must be an SVG path of absolute M, L, H, V and numbers');
    if ((e.lx !== undefined || e.ly !== undefined) && !(num(e.lx) && num(e.ly))) p.push(n + ': lx and ly (where the label sits) must both be numbers');
    if (e.anchor !== undefined && !['start', 'middle', 'end'].includes(e.anchor)) p.push(n + ': anchor must be start, middle or end');
  });
  const ph = m.path;
  if (!ph || typeof ph !== 'object' || !Array.isArray(ph.steps) || !ph.steps.length) p.push('path is missing: { "steps": [{ "id", "name", "sub", "what", "when", "inside", "next" }] }, the happy path of one task, 1 to ' + LIM.steps + ' steps');
  else {
    if (ph.steps.length > LIM.steps) p.push('path: ' + ph.steps.length + ' steps, limit ' + LIM.steps);
    ph.steps.forEach((s, i) => {
      const n = 'step ' + (s && str(s.id) ? s.id : i + 1);
      if (!s || typeof s !== 'object') return p.push(n + ': is not an object');
      card(s, n);
      if (s.next !== undefined && (typeof s.next !== 'string' || s.next.length > LIM.label)) p.push(n + ': next (the label on the arrow after it) must be text up to ' + LIM.label + ' characters');
    });
    if (ph.done !== undefined && (!str(ph.done) || ph.done.length > LIM.done)) p.push('path: done must be text up to ' + LIM.done + ' characters');
  }
  return p;
}

/** Every problem of a project's modules.json: missing, not JSON, a bad shape, a top folder of the repo with no box, a box that names
 *  a folder that does not exist. [] when it matches the repo. */
function modulesProblems(dir) {
  const r = readModules(dir); const name = fwd(path.relative(dir, r.file)) || 'modules.json';
  if (!r.data && !r.error) return [name + ' is missing: write one box per top folder of the repo (pages.md, "modules.json")'];
  if (r.error) return [name + ' is not valid JSON: ' + r.error];
  const p = shapeProblems(r.data).map((x) => name + ': ' + x);
  if (!Array.isArray(r.data.boxes)) return p;
  const covered = new Set();
  for (const b of r.data.boxes) {
    if (!b || typeof b !== 'object' || b.outside) continue;
    const f = boxPath(b);
    if (!f || path.isAbsolute(f) || /^[a-z]:/i.test(f) || f.split('/').includes('..')) { p.push(name + ': box ' + b.id + ': "' + f + '" must be a path inside the repo, or mark the box "outside": true'); continue; }
    if (!fs.existsSync(path.join(dir, f))) p.push(name + ': box ' + b.id + ' names "' + f + '", which does not exist in the repo: fix its name (or "folder"), mark it "outside": true, or remove it');
    else covered.add(f.split('/')[0]);
  }
  for (const f of topFolders(dir)) if (!covered.has(f)) p.push(name + ': the folder "' + f + '/" has no box: add one (id, name, sub, x, y, what, when, inside)');
  return p;
}

// ---- Drawing ----
function points(d) {
  const pts = []; let x = 0; let y = 0; const re = /([MLHV])([^MLHV]*)/g; let k;
  while ((k = re.exec(d))) { const n = k[2].trim().split(/[\s,]+/).filter(Boolean).map(Number); if (k[1] === 'H') x = n[0]; else if (k[1] === 'V') y = n[0]; else { x = n[0]; y = n[1]; } pts.push([x, y]); }
  return pts;
}
/** Where an edge's label sits: the middle of its longest segment, above a level one, beside an upright one. */
function labelAt(d) {
  const p = points(d); let best = null;
  for (let i = 1; i < p.length; i++) { const len = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); if (!best || len > best.len) best = { len, a: p[i - 1], b: p[i] }; }
  if (!best) return [p[0] ? p[0][0] : 0, p[0] ? p[0][1] : 0, 'middle'];
  const mx = Math.round((best.a[0] + best.b[0]) / 2); const my = Math.round((best.a[1] + best.b[1]) / 2);
  return best.a[1] === best.b[1] ? [mx, my - 7, 'middle'] : [mx + 6, my + 4, 'start'];
}
/** An arrow between two boxes without a drawn path: level in a row, upright in a column, else down (or up) then across. */
function route(a, b) {
  const W = BOX.w; const H = BOX.h; const ax = a.x + W / 2; const ay = a.y + H / 2; const by = b.y + H / 2;
  if (Math.abs(a.y - b.y) < H) return a.x < b.x ? 'M' + (a.x + W) + ',' + ay + 'H' + (b.x - 4) : 'M' + a.x + ',' + ay + 'H' + (b.x + W + 4);
  if (Math.abs(a.x - b.x) < W) return a.y < b.y ? 'M' + ax + ',' + (a.y + H) + 'V' + (b.y - 4) : 'M' + ax + ',' + a.y + 'V' + (b.y + H + 4);
  return 'M' + ax + ',' + (a.y < b.y ? a.y + H : a.y) + 'V' + by + 'H' + (a.x < b.x ? b.x - 4 : b.x + W + 4);
}
const marker = (id) => '<defs><marker id="mxA-' + id + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0L10,5L0,10z" class="mx-ah"/></marker></defs>';
const arrow = (id, d, label, at) => '<path class="mx-e" d="' + esc(d) + '" marker-end="url(#mxA-' + id + ')"/>' + (str(label) ? '<text class="mx-lb" x="' + at[0] + '" y="' + at[1] + '" text-anchor="' + at[2] + '">' + esc(label) + '</text>' : '');
/** One box. live: a button that opens its popover (the overview); mark: "+" or "~" on a change picture; dim: untouched on one. */
function box(b, x, y, w, o) {
  const cls = 'mx-n' + (b.outside ? ' out' : '') + (o.mark ? ' ch' : o.dim ? ' dim' : '');
  const attrs = o.live ? ' data-box="' + esc(b.id) + '" tabindex="0" role="button" aria-haspopup="dialog" aria-expanded="false" aria-label="' + esc(b.name + ': ' + b.sub) + '"' : ' data-mx="' + esc(b.id) + '"' + (o.mark ? ' data-mark="' + o.mark + '"' : '');
  return '<g class="' + cls + '"' + attrs + '><rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + BOX.h + '" rx="10"/><text x="' + (x + 12) + '" y="' + (y + 23) + '" class="t">' + esc((o.mark ? o.mark + ' ' : '') + b.name + (o.live ? ' ›' : '')) + '</text><text x="' + (x + 12) + '" y="' + (y + 43) + '" class="s">' + esc(b.sub) + '</text></g>';
}
/** The system picture: the repo's boxes inside a dashed frame named after it, outside boxes left of it, labelled arrows.
 *  o: { id, live, marks: { boxId: "+"|"~" }, extra: [boxes not in modules.json, already placed] }. */
function sysSvg(m, o) {
  const opt = o || {}; const id = opt.id || 'sys'; const marks = opt.marks || null;
  const all = m.boxes.concat(opt.extra || []); const inner = all.filter((b) => !b.outside);
  const fx0 = Math.min(...inner.map((b) => b.x)) - 20; const fy0 = Math.min(...inner.map((b) => b.y)) - 30;
  const fx1 = Math.max(...inner.map((b) => b.x + BOX.w)) + 20; const fy1 = Math.max(...inner.map((b) => b.y + BOX.h)) + 20;
  const w = Math.max(fx1, ...all.map((b) => b.x + BOX.w)) + 10; const h = Math.max(fy1, ...all.map((b) => b.y + BOX.h)) + 6;
  const by = {}; for (const b of all) by[b.id] = b;
  let s = '<svg class="mx" viewBox="0 0 ' + w + ' ' + h + '" ' + (opt.live ? 'role="group"' : 'role="img"') + ' aria-label="' + esc(opt.label || m.frame + ': how it is built') + '" style="max-width:' + w + 'px">' + marker(id);
  s += '<rect class="mx-fr" x="' + fx0 + '" y="' + fy0 + '" width="' + (fx1 - fx0) + '" height="' + (fy1 - fy0) + '" rx="12"/><text class="mx-fl" x="' + (fx0 + 12) + '" y="' + (fy0 + 16) + '">' + esc(m.frame) + '</text>';
  for (const e of m.edges || []) {
    const d = str(e.path) ? e.path.trim() : route(by[e.from], by[e.to]);
    s += arrow(id, d, e.label, num(e.lx) && num(e.ly) ? [e.lx, e.ly, e.anchor || 'middle'] : labelAt(d));
  }
  for (const b of all) s += box(b, b.x, b.y, BOX.w, { live: opt.live, mark: marks ? marks[b.id] : null, dim: !!marks && !marks[b.id] });
  return s + '</svg>';
}
/** The happy path: numbered steps left to right, a labelled arrow after each, and a Done circle. */
function pathSvg(m, o) {
  const opt = o || {}; const id = opt.id || 'path'; const st = m.path.steps; const W = STEP.w; const G = STEP.gap;
  const lastEnd = 10 + (st.length - 1) * (W + G) + W; const cx = lastEnd + 82; const w = cx + 48; const h = 110;
  let s = '<svg class="mx" viewBox="0 0 ' + w + ' ' + h + '" ' + (opt.live ? 'role="group"' : 'role="img"') + ' aria-label="' + esc('Solving a task: the happy path') + '" style="max-width:' + w + 'px">' + marker(id);
  st.forEach((x, i) => {
    const bx = 10 + i * (W + G); const end = i < st.length - 1 ? bx + W + G - 4 : cx - 30;
    s += arrow(id, 'M' + (bx + W) + ',70H' + end, x.next, [Math.round((bx + W + end) / 2), 30, 'middle']);
    s += box(Object.assign({}, x, { name: (i + 1) + ' ' + x.name }), bx, STEP.y, W, { live: opt.live });
  });
  return s + '<circle cx="' + cx + '" cy="70" r="26" class="mx-done"/><text x="' + cx + '" y="75" text-anchor="middle" class="mx-dt">' + esc(m.path.done || 'Done') + '</text></svg>';
}
/** One popover per box and per step, hidden until its box is pressed: What it does, When, What is inside. */
function popovers(m) {
  return m.boxes.concat(m.path.steps).map((b) => '<div class="mx-pop" data-pop="' + esc(b.id) + '" role="dialog" aria-label="' + esc(b.name) + '" hidden><div class="mx-ph"><b>' + esc(b.name) + '</b><button type="button" class="mx-close" aria-label="Close">×</button></div><div class="mx-pg">' +
    '<section><h5>What it does</h5><p>' + esc(b.what) + '</p></section><section><h5>When</h5><p>' + esc(b.when) + '</p></section>' +
    (b.inside.length ? '<section><h5>What is inside</h5><ul>' + b.inside.map((r) => '<li><b>' + esc(r[0]) + '</b>: ' + esc(r[1]) + '</li>').join('') + '</ul></section>' : '') + '</div></div>').join('');
}
const SWIPE = '<p class="mx-swipe">Swipe the picture sideways to see all of it.</p>';
/** The overview page's body: both pictures, live, and the popovers. */
function overviewBody(m) {
  return '<h1>' + esc(m.frame) + ': how the repo is built</h1>' +
    '<section><h2>How it is built</h2><p class="cap">The real folders of the repo. Press one to see what it holds.</p><div class="mx-dia">' + sysSvg(m, { id: 'sys', live: true }) + '</div>' + SWIPE + '</section>' +
    '<section><h2>Solving a task: the happy path</h2><p class="cap">Press a step.</p><div class="mx-dia">' + pathSvg(m, { id: 'path', live: true }) + '</div>' + SWIPE + '</section>' + popovers(m);
}

/** Which boxes a list of files touches: { marks: { boxId: "+"|"~" }, extra: [placed boxes for touched folders with no box], loose: [root files with no box] }.
 *  A file belongs to the box whose folder holds it (the deepest one), else to the box of its top folder. "~": the folder exists
 *  today; "+": it does not yet (a new folder, or a box drawn ahead of its folder). */
function changeMarks(m, files, dir) {
  const marks = {}; const extra = []; const loose = [];
  const boxes = m.boxes.filter((b) => !b.outside).map((b) => ({ b, f: boxPath(b) }));
  const isNew = (f) => !dir || !fs.existsSync(path.join(dir, f));
  const inner = boxes.map((x) => x.b); const baseX = (inner.length ? Math.min(...inner.map((b) => b.x)) : 20); const rowY = (inner.length ? Math.max(...inner.map((b) => b.y)) : 0) + 110;
  for (const raw of files || []) {
    const f = fwd(String(raw || '').trim()).replace(/^\.\//, '');
    if (!f || f.startsWith('/') || /^[a-z]:/i.test(f) || f.split('/').includes('..')) continue;
    let hit = null; for (const x of boxes) if ((f === x.f || f.startsWith(x.f + '/')) && (!hit || x.f.length > hit.f.length)) hit = x;
    const top = f.split('/')[0];
    if (!hit && f.includes('/')) hit = boxes.find((x) => x.f.split('/')[0] === top) || null;
    if (hit) { if (!marks[hit.b.id]) marks[hit.b.id] = isNew(hit.f) ? '+' : '~'; continue; }
    if (!f.includes('/')) { if (!loose.includes(f)) loose.push(f); continue; }
    if (extra.some((e) => e.folder === top)) continue;
    const e = { id: 'new-' + (extra.length + 1), folder: top, name: (top + '/').slice(0, LIM.name), sub: isNew(top) ? 'new folder' : 'no box yet', x: baseX + extra.length * 180, y: rowY };
    extra.push(e); marks[e.id] = isNew(top) ? '+' : '~';
  }
  return { marks, extra, loose };
}
/** The "What we change" picture for the plan and explain pages; '' when the files touch no box. */
function changeFigure(m, files, dir, id) {
  const c = changeMarks(m, files, dir);
  if (!Object.keys(c.marks).length && !c.loose.length) return '';
  return '<style>' + CSS + '</style><div class="mx-wc" data-what-we-change><p class="mx-key"><span class="mx-k">+ added</span><span class="mx-k">~ changed</span><span>The other parts stay as they are.</span></p>' +
    '<div class="mx-dia">' + sysSvg(m, { id: id || 'wc', marks: c.marks, extra: c.extra, label: 'What this changes in ' + m.frame }) + '</div>' + SWIPE +
    (c.loose.length ? '<p class="mx-loose">Also at the root: ' + esc(c.loose.join(' · ')) + '</p>' : '') + '</div>';
}
/** One line for a plan page when the project has no modules.json yet. */
const NO_MODULES = '<p class="mx-none" data-no-modules>No module picture: this project has no modules.json yet (pages.md, "modules.json").</p>';

/** The pictures' look: the page's own colour tokens (DESIGN.md), nothing else. Every page that shows a picture includes it. */
const CSS = '.mx-dia{overflow-x:auto;border:1px solid var(--line);border-radius:12px;padding:8px;-webkit-overflow-scrolling:touch}' +
  '.mx{display:block;width:100%;height:auto;margin:0 auto;font-family:"Segoe UI",system-ui,sans-serif}' +
  '.mx-fr{fill:none;stroke:var(--muted);stroke-width:1.2;stroke-dasharray:4 4}.mx-fl{font:600 11px var(--mono);letter-spacing:.06em;text-transform:uppercase;fill:var(--muted)}' +
  '.mx-n rect{fill:var(--soft);stroke:var(--muted);stroke-width:1.5}.mx-n.out rect{fill:var(--bg);stroke:var(--line);stroke-dasharray:5 4}' +
  '.mx-n .t{font-weight:700;font-size:16px;fill:var(--ink)}.mx-n .s{font-size:13px;fill:var(--muted)}' +
  '.mx-n.dim rect{fill:var(--bg);stroke:var(--line)}.mx-n.dim .t{fill:var(--muted);font-weight:600}' +
  '.mx-n.ch rect{fill:var(--gateB);stroke:var(--gate);stroke-width:2}.mx-n.ch .t{fill:var(--gate)}' +
  '.mx-n[data-box]{cursor:pointer}.mx-n[data-box]:hover rect,.mx-n[aria-expanded="true"] rect{stroke:var(--acc);stroke-width:2.5}' +
  '.mx-n[data-box]:focus{outline:none}.mx-n[data-box]:focus-visible rect{stroke:var(--acc);stroke-width:3}' +
  '.mx-e{fill:none;stroke:var(--muted);stroke-width:1.6}.mx-ah{fill:var(--muted)}' +
  '.mx-lb{font-size:13px;fill:var(--muted);paint-order:stroke;stroke:var(--bg);stroke-width:4px;stroke-linejoin:round}' +
  '.mx-done{fill:var(--okB);stroke:var(--ok);stroke-width:1.5}.mx-dt{font:700 14px "Segoe UI",system-ui,sans-serif;fill:var(--ink)}' +
  '.mx-key{display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;margin:0 0 6px;font-size:13px;color:var(--muted)}' +
  '.mx-k{font:600 12px var(--mono);color:var(--gate);background:var(--gateB);border:1px solid var(--gate);border-radius:999px;padding:0 8px}' +
  '.mx-loose,.mx-none{margin:6px 0 0;font-size:13px;color:var(--muted)}' +
  '.mx-swipe{display:none;margin:4px 0 0;font-size:12.5px;color:var(--muted)}' +
  '@media (max-width:700px){.mx{min-width:620px}.mx-swipe{display:block}}';

module.exports = { modulesFile, readModules, topFolders, shapeProblems, modulesProblems, boxPath, sysSvg, pathSvg, popovers, overviewBody, changeMarks, changeFigure, labelAt, route, NO_MODULES, CSS, LIM };
