# TradeBook Clean Finance Design Guide

TradeBook uses a professional, light-first business interface for web and Electron. The UI should feel calm, fast, and built for repeated accounting, billing, inventory, and reporting work.

## Color Scheme

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| App background | `#f5f7fb` | `#101720` | Main workspace canvas |
| Sidebar/shell | `#ffffff` | `#121b26` | Sidebar, top bar |
| Surface/card | `#ffffff` | `#172231` | Cards, panels, tables |
| Elevated | `#eef3f8` | `#1e2a3a` | Inputs, table headers, nested panels |
| Border | `#dbe4ef` | `#263548` | Primary dividers and card borders |
| Text primary | `#111827` | `#f3f6fb` | Headings and important values |
| Text secondary | `#334155` | `#c0ccdc` | Body text and table cells |
| Text muted | `#64748b` | `#8392a8` | Labels, helper text, metadata |
| Primary action | `#2563eb` | `#3b82f6` | Main buttons, links, active nav |
| Success | `#059669` | `#10b981` | Paid, profit, healthy stock |
| Warning | `#d97706` | `#f59e0b` | Due, low stock, partial payment |
| Danger | `#dc2626` | `#f87171` | Delete, overdue, failed states |

## Layout Rules

- Use `page`, `page-header`, `page-title`, `page-subtitle`, and `toolbar` for top-level pages.
- Use `card`, `card-header`, `card-title`, `card-pad`, and `panel` for surfaces.
- Use `table-wrap` and `data-table` for dense business tables.
- Use `btn-primary`, `btn-secondary`, `btn-ghost`, and `icon-btn` for actions.
- Keep cards at `8px` radius unless a print/document preview requires a sharper paper edge.
- Prefer dense but readable spacing: `16px` card padding, `10-12px` table rows, `24px` page padding on desktop.
- Keep charts and KPI rows compact; avoid marketing-style hero sections inside the app.

## Component Guidance

- Primary action: one per workflow area, usually right side of the page header or checkout panel.
- Secondary actions: export, print, filters, import, and navigation.
- Icon-only actions: edit, delete, ledger, print, collapse, close. Always include `title` or `aria-label`.
- Badges: use green for paid/active, amber for partial/due, blue for confirmed/informational, red for cancelled/overdue.
- Tables: keep labels uppercase and muted; use tabular numbers for INR amounts and quantities.
- Empty states: simple icon, short title, optional one-line message, one action.

## Screen Priorities

- Dashboard should communicate revenue, profit, receivables, low stock, and recent work in one scan.
- POS/Sell should prioritize search, product selection, cart clarity, payment amount, and checkout.
- Invoice detail should keep document preview, payment status, totals, and customer actions visible without crowding.
- Reports should feel like a workbench: tabs, date filters, export actions, KPI summaries, then tables/charts.
- Settings should use a stable two-column management layout and avoid visually heavy nested cards.

## Accessibility And Responsiveness

- Maintain visible focus rings using the primary action color.
- Do not rely on color alone for status; pair color with labels or icons.
- Desktop/Electron screens may be dense, but mobile web screens should stack into one column.
- Text must not overflow buttons, cards, or table action cells; truncate metadata and wrap names where needed.
