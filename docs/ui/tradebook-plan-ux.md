**Plan: Full TradeBook UX/UI Redesign**

**Goal**
Make the actual web/Electron app match the approved showcase direction: professional, elegant, light-first, clean finance/business UI, with better screen hierarchy, spacing, action placement, responsive behavior, and workflow clarity.

**Phase 1: UX Audit And Screen Map**
- Review every major route in the real app:
  - Dashboard
  - POS / Sell
  - Sales
  - Sale Detail / Invoice
  - Quotations
  - Purchases
  - Products
  - Customers
  - Suppliers
  - Inventory
  - Expenses
  - Reports
  - Settings
  - Premium
- For each screen, document:
  - Primary user goal
  - Main action
  - Secondary actions
  - Current layout problems
  - Table/form/card density issues
  - Mobile/web issues
  - Electron desktop issues

**Phase 2: App Shell Redesign**
- Rebuild sidebar to feel like the showcase:
  - Cleaner grouped navigation
  - Better active states
  - Professional Pro/Premium treatment
  - Improved collapsed mode
  - Better user/footer area
- Rework header:
  - Clear business name + current page
  - Better command/search control
  - Cleaner theme/profile/settings actions
  - Less cramped on smaller screens
- Standardize page content width, padding, and scroll behavior across web and Electron.

**Phase 3: Real Design System Components**
Create or refactor reusable components so all pages share one real UX language:
- `PageHeader`
- `ActionToolbar`
- `MetricCard`
- `DataTable`
- `FilterBar`
- `FormSection`
- `DetailPanel`
- `SummaryPanel`
- `StatusBadge`
- `EmptyState`
- `ConfirmDialog`
- `Modal`
- `Tabs`
- `Receipt/InvoicePreviewShell`

These should replace scattered one-off `bg-slate-*`, `rounded-xl`, and custom table/card patterns.

**Phase 4: High-Impact Screen Redesign**
Redesign these first because users see them most:

1. **Dashboard**
   - Match showcase: KPI strip, sales chart, recent activity, low stock alerts.
   - Better date filter area.
   - Cleaner system stats.
   - Stronger visual hierarchy.

2. **POS / Sell**
   - Match showcase layout closely.
   - Product search/category row at top.
   - Product cards with clear stock/price.
   - Cart as a strong right-side checkout panel.
   - Better payment/change/confirm flow.
   - Better empty cart and product-empty states.

3. **Sales And Invoice Detail**
   - Sales list should feel like a billing workbench.
   - Invoice detail should have:
     - Top status/action header
     - Document preview/content area
     - Right-side payment/customer/action summary
     - Cleaner WhatsApp/PDF/print actions
   - Preserve print/PDF behavior.

4. **Reports**
   - Turn into a polished report workbench.
   - Cleaner tabs, date filters, export buttons.
   - Consistent KPI summaries and tables.
   - Analytics should feel integrated, not bolted on.

5. **Customers / Products / Inventory**
   - Better table density.
   - Search/filter/action placement.
   - Cleaner modals/forms.
   - Better row action buttons.
   - Better empty states and import/export flows.

6. **Settings**
   - Redesign as a professional settings console.
   - Left settings nav, right content panel.
   - Group sections cleanly.
   - Reduce nested dark-card clutter.
   - Improve help/about/license pages.

**Phase 5: Form And Modal UX**
- Make forms easier to scan:
  - Section headings
  - Two-column desktop, one-column mobile
  - Better labels/help text
  - Consistent footer actions
- Improve modal sizing and scroll behavior.
- Ensure important buttons are always visible.

**Phase 6: Responsive And Electron Polish**
- Web:
  - Mobile/tablet stacking
  - Horizontal table handling
  - Touch-friendly controls
- Electron:
  - Dense but readable layouts
  - Avoid wasted space
  - Better 1366x768 and 1920x1080 behavior
  - POS must fit without awkward scrolling

**Phase 7: Verification**
- Run:
  - Renderer typecheck
  - Focused UI tests
  - Renderer build
  - Desktop build
  - Installer build
- Manually inspect key screens:
  - Dashboard
  - POS
  - Sales list
  - Invoice detail
  - Customers
  - Products
  - Reports
  - Settings
- Compare each redesigned screen against the showcase direction.

**Implementation Approach**
I’ll do this in controlled batches:

1. Build the real reusable layout/components.
2. Redesign Dashboard and POS first.
3. Redesign Sales/Invoice next.
4. Redesign Reports.
5. Redesign master-data screens: Customers, Products, Suppliers, Inventory.
6. Redesign Settings and Premium.
7. Final consistency pass across all screens.

This avoids another “CSS-only improvement” and makes the real app actually match the approved UX.