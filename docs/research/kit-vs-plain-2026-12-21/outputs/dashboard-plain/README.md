# Regional sales dashboard

A single-page sales dashboard in one file, `index.html`. It has no libraries, no build step and no network requests. The charts are inline SVG drawn by a small script, and the data is an inline JSON block.

## Open it

Double-click `index.html`, or serve the folder with any static server.

## What it shows

- **KPI cards:** total revenue, profit (with margin), best region by profit, and month-over-month growth (December vs November).
- **Revenue by month:** a bar chart. With all regions it is stacked by region. With one region it is a single colour.
- **Profit by month:** a line chart. With all regions there is one line per region. With one region there is a single line.
- **Region by month table:** one row per region and month, with sortable columns (click a heading; click again to reverse).
- **Region filter:** "All regions" or one region. It updates every KPI, chart and table row.
- **Dark mode:** a toggle that remembers its choice in `localStorage`. Until you choose, the page follows your system setting.

## Data

The numbers are invented. They are in the `<script type="application/json" id="dashboard-data">` block near the bottom of the file:

- `months`: the 12 month labels.
- `regions`: one entry per region, with `id`, `name`, `revenue` (12 values) and `costs` (12 values), all in $K.

Profit is calculated as revenue minus costs. To use real figures, replace the values in that block. Keep 12 values per array and the same four regions, or add a region in the `<select>` as well. The colour slots are fixed per region in their listed order (North America, EMEA, APAC, LATAM).

## Accessibility

- Every control has a label. The filter is a native `<select>`, and the theme toggle exposes its state with `aria-pressed`.
- Each month in both charts is a focusable element. Focus, or hover, shows its values in a tooltip. Each one has a text label that names the values.
- The table is the full data alternative for the charts. Its sortable headers use `aria-sort`.
- Colour is never the only cue. Series carry a legend, and the growth figure says "Up" or "Down" in text.
- Palette: the four region colours come from the validated categorical palette in the dataviz method. Light and dark values are validated against their surfaces. Some light-mode colours are below 3:1 on white, so the legend, table and tooltips carry the identity of each region as well as colour.
- Focus rings are visible in both themes. Motion is disabled when the viewer prefers reduced motion.

## Responsive

The layout runs from 360px wide upward. The KPI cards sit two to a row on phones and four to a row from 960px. The charts stack on narrow screens and sit side by side from 900px. The charts redraw when their container changes size. The table scrolls sideways inside its own box, so the page itself never scrolls horizontally.

## Browser support

Current versions of Chrome, Firefox, Safari and Edge. It uses ES2015 syntax, `ResizeObserver` (with a window-resize fallback) and CSS custom properties.
