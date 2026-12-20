'use strict';
// An option picture is one inline <svg>, drawn offline. An allow-list, not a deny-list: exactly one <svg> root and nothing outside
// it, only the elements and attributes below, no comment, CDATA or entity beyond the five, no url(, javascript, expression.
const ELEMENTS = ['svg', 'g', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'path', 'text', 'tspan', 'title', 'desc', 'defs'];
const ATTRS = ['viewBox', 'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points', 'fill', 'stroke',
  'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'fill-opacity', 'stroke-opacity', 'transform',
  'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'xmlns']; // no id or class: a picture must not take over a page control (id="auto")
const ENTITY = /&(?:amp|lt|gt|quot|#39);/g;
const BAD_VALUE = /url\s*\(|javascript|expression|\/\/|&/i; // "//": no network address (an xmlns of http://… is refused, inline svg needs none); after the five entities are taken out, any "&" (also "&#") is refused
const TAG = /<(\/?)([A-Za-z][A-Za-z0-9]*)((?:\s+[A-Za-z][A-Za-z0-9:-]*\s*=\s*(?:"[^"<>]*"|'[^'<>]*'))*)\s*(\/?)>/y;
const ATTR = /([A-Za-z][A-Za-z0-9:-]*)\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)')/g;

/** '' when s is an accepted picture, else the reason it is refused. */
function svgProblem(s) {
  if (typeof s !== 'string') return 'expected text';
  const v = s.trim();
  const one = 'expected one inline <svg>…</svg>';
  if (!v.startsWith('<svg') || !v.endsWith('</svg>')) return one;
  const stack = [];
  let i = 0;
  let closed = false;
  while (i < v.length) {
    if (v[i] !== '<') {
      const j = v.indexOf('<', i);
      const text = v.slice(i, j < 0 ? v.length : j);
      if (stack.length === 0) return one;
      if (text.replace(ENTITY, '').includes('&') || text.includes('>')) return 'text with an entity or a character a picture may not hold';
      i += text.length;
      continue;
    }
    TAG.lastIndex = i;
    const m = TAG.exec(v);
    if (!m) return 'markup a picture may not hold (a comment, CDATA, a doctype or a malformed tag)';
    const [all, slash, name, attrs, self] = m;
    if (!ELEMENTS.includes(name)) return 'the element <' + name + '> is not allowed in a picture';
    if (closed) return one; // something after the one root closed
    if (slash) {
      if (attrs.trim() || self || stack.pop() !== name) return 'a closing tag that does not match';
      if (stack.length === 0) closed = true;
    } else {
      if (stack.length === 0 && (name !== 'svg' || i !== 0)) return one;
      for (const a of attrs.matchAll(ATTR)) {
        if (!ATTRS.includes(a[1])) return 'the attribute ' + a[1] + ' is not allowed in a picture';
        if (BAD_VALUE.test((a[2] !== undefined ? a[2] : a[3]).replace(ENTITY, ''))) return 'the value of ' + a[1] + ' may not hold url(, javascript, an entity or an expression';
      }
      if (self) { if (stack.length === 0) closed = true; } else stack.push(name);
    }
    i += all.length;
  }
  return closed && stack.length === 0 ? '' : one;
}

module.exports = { svgProblem, ELEMENTS, ATTRS };
