# TradeBook UX/UI Redesign Implementation Plan

Status: In progress  
Design direction: Clean Finance, light-first, professional, elegant, dense but readable  
Reference demo: `docs/ui/tradebook-ui-showcase.html`  
Design guide: `docs/ui/tradebook-design-guide.md`

## Goal

Redesign the actual TradeBook web and Electron app so the real screens match the approved showcase direction, not just the color tokens. Every major panel should have clear hierarchy, consistent actions, elegant spacing, good responsive behavior, and workflow-friendly layouts for billing, inventory, reports, and settings.

## Implementation Checklist

- [x] Create static UI showcase for Dashboard, Invoice, and Sell/POS.
- [x] Create Clean Finance design guide and color scheme reference.
- [x] Add initial shared design tokens and basic primitives.
- [x] Build full shared UX primitives: page layouts, filter bars, metric grids, tables, detail shells, form sections, summary panels, and tab bars.
- [ ] Redesign app shell: sidebar, header, search, page spacing, responsive behavior.
- [x] Redesign Dashboard to match the showcase structure and workflow hierarchy.
- [x] Redesign POS/Sell to match the showcase product/cart checkout experience.
- [ ] Redesign Sales list and Invoice detail as a billing workbench.
- [x] Redesign Reports as a professional report workbench.
- [ ] Redesign master-data screens: Customers, Products, Suppliers, Inventory.
- [ ] Redesign transaction screens: Purchases, Expenses, Quotations.
- [ ] Redesign Settings, Premium, Help, About, License, Backup, Users, Branches, and Audit Log.
- [ ] Run a consistency pass for cards, tables, forms, modals, empty states, loading states, and status colors.
- [ ] Verify responsive web layouts and Electron desktop layouts.
- [ ] Run typechecks, focused tests, renderer build, desktop build, and installer build.

## Screen UX Targets

### Dashboard
- KPI strip: revenue, profit, receivables, low stock, invoices, expenses.
- Main content: sales trend, top products, recent activity, low-stock alerts.
- Date controls should live in a compact toolbar.
- Cards should be scan-friendly and avoid oversized dark dashboard styling.

### POS / Sell
- Left side: search, barcode scan, product grid, stock and price visibility.
- Right side: cart summary, item controls, cash received, change, checkout.
- Empty cart should be calm and helpful.
- Must fit common Electron desktop sizes without awkward scrolling.

### Sales And Invoice Detail
- Sales list should feel like a billing workbench with search/filter/actions.
- Invoice detail should use a document + side summary layout:
  - invoice/customer status header
  - print/PDF/WhatsApp/payment actions
  - item table/document preview
  - right-side payment, customer, and timeline summary
- Print/PDF behavior must remain unchanged.

### Reports
- Treat as a report workbench.
- Tabs should be professional and horizontally scrollable.
- Each tab should use the same pattern: filters, actions, KPIs, chart/table.
- Export actions should be consistent and premium-gated where needed.

### Master Data
- Customers, Products, Suppliers, Inventory should share table UX.
- Search and filters should align with actions.
- Row actions should be icon-only with accessible labels.
- Import/export workflows should use clear secondary buttons.

### Settings
- Keep left navigation and right content, but reduce nested visual noise.
- Use form sections with titles and help text.
- Keep save actions visible and consistent.
- Premium settings should clearly show locked/unlocked state.

## Progress Log

- 2026-05-05: Created approved static showcase and design guide.
- 2026-05-05: Added initial shared tokens, basic design primitives, light-first default, and first-pass shell/Dashboard/POS/Customers/Reports polish. Renderer build, desktop build, installer build, and focused tests passed.
- 2026-05-05: Started full UX redesign plan file to guide screen-by-screen implementation and progress tracking.
- 2026-05-05: Expanded shared UX primitives and CSS utilities for filter bars, metric grids, split workspaces, summary panels, form sections, and reusable tab bars.
- 2026-05-05: Refined Dashboard and POS/Sell toward the approved showcase UX with real filter bars, metric grids, professional card headers, and a clearer cart/checkout panel.
- 2026-05-05: Refined Reports with the reusable workbench tab bar and began converting invoice detail into the billing workbench pattern with cleaner header, actions, table, and side cards.
