'use strict';
// The live look (on every page since 18 Dec) loads one web font, Heebo, from fonts.googleapis.com and fonts.gstatic.com; the page
// works offline. Nothing else on a page may come from the web. offline(html) drops exactly those: the <link> tags that point at one of
// the two font hosts, then any other address on them, so a test can assert "no http(s)://" and "no <link" on what is left.
const FONT_HOST = 'https:\\/\\/fonts\\.(?:googleapis|gstatic)\\.com(?:[/?#][^"\'\\s)<>]*)?(?=["\'\\s)<>]|$)';
const FONT_LINK = new RegExp('<link\\b[^>]*\\bhref="' + FONT_HOST + '"[^>]*>', 'g');
const FONT_URL = new RegExp(FONT_HOST, 'g');
const offline = (html) => String(html).replace(FONT_LINK, '').replace(FONT_URL, '');

module.exports = { offline };
