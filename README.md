# 📖 TradeBook v3.2

**Free, open-source trade management for small businesses.**

A complete business management platform — POS, invoicing, inventory, purchases, expenses, reports, and more — available as a **Windows desktop app** (offline-first) and a **self-hosted web portal**.

[![MIT License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Version](https://img.shields.io/badge/version-3.2.0-blue.svg)](https://github.com/techknowledgedev/tradebook/releases)
[![Electron](https://img.shields.io/badge/Electron-33-47848f.svg)](https://www.electronjs.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB.svg)](https://react.dev/)

🌐 **[Live Showcase →](https://techknowledgedev.github.io/tradebook)**  
📖 **[Full Guide →](https://techknowledgedev.github.io/tradebook/guide.html)**  
🛡️ **[Admin Guide →](docs/ADMIN_GUIDE.md)**  
⬇ **[Download Latest Release →](https://github.com/techknowledgedev/tradebook/releases)**

---

## ✨ Features

| Module | What it does |
|---|---|
| 🧾 **Sales & POS** | Create invoices, POS quick-checkout, credit/partial payments, sale returns, payment status tracking |
| 📋 **Quotations** | Create estimates/quotations, mark accepted/rejected, convert to invoice automatically |
| 🚚 **Delivery Challans** | Generate delivery challans from invoices, track delivery status, print PDF |
| 🛒 **Purchases** | Record purchases from suppliers, auto-update stock levels and cost prices |
| 📦 **Inventory** | Product catalogue, categories, SKUs, barcodes, CSV export, stock tracking, low-stock alerts |
| 👥 **Customers** | Full ledger, credit limits, payment history, aging reports |
| 🏭 **Suppliers** | Supplier ledger, bank details, outstanding balance |
| 💸 **Expenses** | Track all business expenses by category — feeds into P&L |
| 📊 **Reports** | P&L, sales trend chart, top products, customer aging with bucket breakdown |
| 🏢 **Multi-Branch** | Manage multiple locations, assign users per branch |
| 👤 **User Roles** | Owner / Admin / Cashier — 3-tier access control |
| 🔍 **Audit Log** | Every action logged with user, timestamp, before/after |
| 💰 **Day Close** | Cash sessions with float, live expected-cash, and variance Z-reports |
| 🔔 **Payment Reminders** | Overdue-invoice list with SMS/WhatsApp sends and per-customer opt-out |
| 🧮 **GST Returns** | GSTR-1 (B2B/B2CS) and GSTR-3B summary export as CSV/JSON |
| 💾 **Backup & Restore** | One-click backup to `.tradebook-backup` file, optional cloud sync (Beta) |
| 🖨️ **Print & PDF** | A4/A5 GST invoice print, 80mm thermal receipts, barcode labels, PDF export |
| 📱 **Mobile (PWA)** | Web portal installs on Android/iOS as an app — offline shell, POS shortcuts |
| 🌙 **Theme** | Dark / Light / System theme toggle |
| 🌐 **i18n** | English, Hindi, Urdu, Arabic |

### GST Invoice Features
- GSTIN and Udyam (MSME) registration number on invoices
- Business logo shown on invoice header
- CGST / SGST breakdown always visible (shows 0% when untaxed)
- Amount in words (Indian number system)
- Bank details printed on invoice footer
- Payment status: **Confirmed → Partial → Paid** auto-updates after payment

---

## 🖥️ Desktop App (Windows)

Works **100% offline**. Data stored in a local SQLite file. No account, no subscription, no internet required.

### Download & Install
1. Go to [Releases](https://github.com/techknowledgedev/tradebook/releases)
2. Download `TradeBook-3.1.0-x64.exe`
3. Run the installer (Windows may show SmartScreen — click "More info → Run anyway")
4. Launch **TradeBook** from the Start Menu or desktop shortcut
5. Login: `admin` / `admin123` — **change password immediately in Settings → Users**

### System Requirements
- Windows 10 / 11 (x64)
- 4 GB RAM minimum
- 300 MB disk space

---

## 🌐 Web Portal (Self-Hosted)

Access from any browser. Deploy with Docker Compose on your own server.

```bash
git clone https://github.com/techknowledgedev/tradebook.git
cd tradebook
docker-compose up -d
```

Then open `http://localhost:3000` in your browser.

Default credentials: `admin` / `admin123`

---

## 🛠️ Development Setup

**Prerequisites:** Node.js 20+, pnpm 9+

```bash
# Clone
git clone https://github.com/techknowledgedev/tradebook.git
cd tradebook

# Install dependencies
pnpm install

# Run in development mode (Electron + Vite hot reload)
pnpm run dev

# Build the Windows installer
cd packages/desktop
pnpm run dist
```

### Project Structure

```
tradebook/
├── packages/
│   ├── desktop/      # Electron main process + packaging
│   ├── renderer/     # React frontend (shared by desktop & web)
│   ├── server/       # Hono HTTP server (for web portal)
│   └── shared/       # tRPC routers, Drizzle schema, utilities
├── docs/             # GitHub Pages showcase site
├── assets/           # App icons
└── docker-compose.yml
```

### Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS |
| Desktop | Electron 33, electron-vite |
| API | tRPC v11 (IPC in desktop, HTTP in web) |
| Database | SQLite / LibSQL + Drizzle ORM |
| Web Server | Hono (lightweight HTTP framework) |
| State | Zustand |
| Charts | Recharts |
| PDF | jsPDF + jspdf-autotable |
| Build | Turborepo, pnpm workspaces |
| Testing | Vitest |

---

## 📁 Data Location (Desktop)

```
%APPDATA%\@tradebook\desktop\tradebook.db
```

To backup: copy that single file. To restore: replace it while the app is closed. The same folder holds `error.log` (startup/runtime diagnostics).

---

## 🗺️ Roadmap

### ✅ v3.0 (Released)
- Full POS and invoicing with GST support
- Purchase management and inventory tracking
- Customer and supplier ledgers
- Expense tracking → feeds P&L
- Dashboard with 8 KPI cards
- P&L, Sales Trend, Top Products reports
- Multi-branch and 3-tier user roles
- Audit log with full history
- Payment status tracking (confirmed / partial / paid)
- GSTIN + Udyam number on invoices
- Business logo upload → shows on invoice and app header
- CGST/SGST always shown (0% display for non-taxable invoices)
- Dark / Light / System theme with persistent preference
- Help & Guide system built into Settings
- i18n support: English, Hindi, Urdu, Arabic
- Windows NSIS installer + self-hosted Docker option

### ✅ v3.1 (Released — April 2026)
- ✅ Bulk CSV product export (+ import template download)
- ✅ Quotation / estimate module — draft → sent → accepted → converted to invoice (premium)
- ✅ Delivery challan printing — generate from invoice, PDF export, edit & track status
- ✅ Barcode scanner support (premium)
- ✅ Customer aging report improvements
- ✅ Recurring invoices (premium)

### ✅ v3.2 (Released — July 2026)
- ✅ PWA / mobile companion — install the web portal on your phone, offline app shell
- ✅ Mobile-responsive layout (drawer navigation)
- ✅ GSTR-1 / GSTR-3B export (CSV/JSON)
- ✅ Day close / cash sessions (Z-report)
- ✅ Payment reminders (SMS/WhatsApp) with opt-out
- ✅ Purchase & expense attachments (bill photos / PDFs)
- ✅ Barcode label printing (Avery A4 presets)
- ✅ Desktop ↔ cloud sync (Beta, LibSQL embedded replica)
- ✅ Keyboard shortcuts (G-navigation, F2/F10 POS) + command palette

### 💡 v4.0 (Next)
- WhatsApp invoice sharing (premium)
- SMS/email payment reminder scheduling (premium)
- E-invoice (IRP) API integration
- Composite items / bill of materials
- Cloud auto-backup (Google Drive) (premium)
- Custom invoice templates (premium)
- Multi-currency per invoice (premium)

---

## 🤝 Contributing

Pull requests are welcome. For major changes, please open an issue first.

1. Fork the repo
2. Create a feature branch: `git checkout -b feature/my-feature`
3. Commit your changes: `git commit -m 'Add my feature'`
4. Push: `git push origin feature/my-feature`
5. Open a Pull Request

---

## 📬 Contact

**Developer:** Devesh  
**Email:** [techknowledgedev@gmail.com](mailto:techknowledgedev@gmail.com)  

For custom features, deployment help, white-labeling, or support — reach out via email or open a GitHub issue.

---

## 📄 License

[MIT](LICENSE) — free to use, modify, and distribute.

---

*Built with ❤️ for small businesses.*
