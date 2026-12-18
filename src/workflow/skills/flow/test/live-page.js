'use strict';
// Every page wears the live look (parts/interview-live.js, owner decision 18 Dec). It adds its own scripts around the page's: one early
// script in <head> (saved theme and language) and three at the end (translateRuntime, liveRuntime, chat). An interview page's data:
// `const D_HE = <lang is he> ? {...} : null;` then the plain `const D = {...};` line. These helpers give a test the page's own script and its English D.
const LIVE_SCRIPT = /^\((?:function\(\)\{try\{var t=localStorage|function (?:translateRuntime|liveRuntime|chat)\()/;

/** The bodies of the page's own <script> tags, in order, without the live look's. */
const ownScripts = (html) => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).filter((s) => !LIVE_SCRIPT.test(s));
/** The page without the live look's scripts: its markup and its own scripts (the look's Hebrew word list names every label it can swap). */
const withoutLook = (html) => html.replace(/<script>([\s\S]*?)<\/script>/g, (all, body) => (LIVE_SCRIPT.test(body) ? '' : all));
/** The page's own last script (its runtime with its data). */
const pageScript = (html) => ownScripts(html).pop();
/** The English data of an interview page (the `{...}` that `const D = ` ends with), parsed. */
function englishData(html) {
  const line = html.slice(html.indexOf('const D = '));
  const at = line.indexOf('{');
  return JSON.parse(line.slice(at, line.indexOf(';\n'))); // JSON reads the page's \u003c escapes back as "<"
}

module.exports = { ownScripts, withoutLook, pageScript, englishData };
