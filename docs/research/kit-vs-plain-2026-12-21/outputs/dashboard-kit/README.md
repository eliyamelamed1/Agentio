# Sales dashboard 2026

A single-page sales dashboard in one file, `index.html`. It shows 12 months of revenue and costs for four regions (North, South, East, West).

The page has no libraries and no build step. The data is inline JSON, and the charts are inline SVG drawn by the page's own script.

## Open it

Open `index.html` in any modern browser. Nothing needs to be installed or served.

## What it shows

- **KPI cards:** total revenue, profit (with margin), best region (highest profit), and revenue growth from the previous month to the latest one.
- **Revenue per month:** bar chart.
- **Profit per month:** line chart (revenue minus costs).
- **Region filter:** "All regions" or a single region. Every number, chart and table row updates.
- **Region by month table:** one row per region and month. Click a column heading (or press Enter or Space on it) to sort. Click again to reverse the order.
- **Dark mode:** the toggle remembers your choice in this browser. The first visit follows your system setting.

On a phone, the table scrolls sideways inside its own box. The page itself does not scroll sideways.

## Your data

The numbers are invented sample data. They live in the `<script type="application/json" id="sales-data">` block in `index.html`:

```json
{
  "period": "Jan–Dec 2026",
  "currency": "USD",
  "months": ["Jan", "Feb", "...", "Dec"],
  "regions": [
    { "name": "North", "revenue": [12 numbers], "costs": [12 numbers] }
  ]
}
```

To use your own figures, replace the values, keeping 12 months and the same shape. Add or remove regions freely. The region filter is built from the list.

## Definitions

- **Profit** = revenue − costs.
- **Margin** = profit ÷ revenue.
- **Best region** = the region with the highest profit in the current selection.
- **Growth** = (latest month − previous month) ÷ previous month, for the current selection.

## Tests

The logic (totals, growth, best region, filtering, sorting) is in the page's `<script id="app">` block. It has no DOM dependencies, so it can be tested in Node with no extra packages:

```sh
npm test
```

The tests are in `test/dashboard.test.js`. They read `index.html` directly, so they always test the file you ship.

## Accessibility

- Every control has a visible label. The region filter is a native `<select>`, and the theme toggle reports its state with `aria-pressed`.
- Charts are labelled SVG images. Each bar and point shows its value on hover. The table lists values per region and month, but the all-regions monthly totals are shown only in the charts' hover tooltips, which keyboard and screen-reader users cannot reach yet. This is a known gap.
- Focus rings are visible in both themes. The skip link goes straight to the content.
- Colors are chosen to keep text contrast high in light and dark mode. Growth direction is shown with an arrow and with text for screen readers.
- Motion is disabled for users who ask for reduced motion.

## Files

- `index.html`: the whole dashboard (markup, styles, data, logic, charts).
- `test/dashboard.test.js`: tests for the logic.
- `package.json`: the `npm test` script.
- `README.md`: this file.
