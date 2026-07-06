# TradeBook — Multi-Branch & Multi-User Guide

How users, roles, and branches work across the **desktop app** (Electron, offline) and the **self-hosted web server** (Hono + Docker), and how to run each deployment shape.

---

## 1. The Model

### Roles (both platforms)

| Role | Can do | Cannot do |
|------|--------|-----------|
| **Owner** | Everything, including managing owner/admin accounts and licenses | Demote/deactivate the **last** active owner (system-enforced) |
| **Admin** | Manage business data, settings, branches; manage **cashier/viewer** users | Create, promote, demote, reset passwords of, or deactivate **owner/admin** accounts; change own role |
| **Cashier** | POS, sales, quotations, customers, day-to-day operations | User management, settings changes, seeing API keys / bank details in settings |
| **Viewer** | Read-only reporting | Any mutation |

> The owner/admin boundary is enforced server-side in the tRPC routers (not just hidden in the UI), so it holds even against a crafted API call.

### Branches

- Every branch-scopable record (products, stock, customers, suppliers, sales, purchases, quotations, expenses, cash sessions, accounting entries) carries a `branchId`.
- **A user's ACTIVE branch decides what they see:**
  - `branchId = null` → **all-branch user** (typical for owners/admins). Sees and can act on every branch; may pass an explicit `branchId` when creating records.
  - `branchId = N` → **branch-assigned user**. Every list/read/update/delete is automatically filtered to branch N by the routers, and every record they create is stamped with branch N. Attempts to write into another branch are rejected with `FORBIDDEN`.
- **Multi-branch managers (branch sets):** a user can be assigned a *set* of branches (Settings → Users → branch checkboxes; stored in `user_branches`). They work in one **active branch** at a time and switch via the branch dropdown in the header — the switch is validated server-side against their set and re-issues the session token. Unrestricted owners/admins can also use the switcher to *focus* one branch (or return to "All branches"). Assignment semantics: **none checked = all branches · one = fixed branch · several = switchable set.**
- **Per-branch stock** lives in `product_stocks` (`productId × branchId` unique), moved between branches with the **Stock Transfer** module which writes a double-sided audit trail.
- **Shared across branches (by design):** product catalogue definitions, categories, expense categories, settings (business profile), user accounts.
- **Branch lifecycle:** a branch that still owns data cannot be hard-deleted — deactivate it instead (Settings → Branches). This prevents orphaned records escaping isolation filters.

---

## 2. Desktop App (Electron) — how multi-user works

The desktop app is **fully offline, single machine, one shared database** (`%APPDATA%/tradebook/tradebook.db`).

```
┌───────────────────────── One Windows PC ─────────────────────────┐
│  TradeBook.exe                                                   │
│  ┌───────────┐   IPC (tRPC)   ┌─────────────────┐   ┌──────────┐ │
│  │ Renderer  │ ─────────────► │ Main process     │──►│ SQLite   │ │
│  │ (React)   │ ◄───────────── │ session store +  │   │ tradebook│ │
│  └───────────┘                │ role/branch guard│   │   .db    │ │
└──────────────────────────────────────────────────────────────────┘
```

- **Multiple users, one machine:** create accounts in Settings → Users. Staff log in/out on the same PC (login screen, 12-hour session). Every invoice records `createdBy`, so per-cashier accountability works even on shared hardware.
- **Multiple branches, one machine:** works out of the box — e.g. the owner manages two shops from one back-office PC, switching data views per branch; branch-assigned staff accounts only ever see their own branch.
- **Multiple machines?** The desktop SQLite file must not be shared over a network drive (SQLite + SMB = corruption risk). For more than one till/PC, use the web deployment below — same codebase, same features.

### Typical desktop setups

| Scenario | Setup |
|----------|-------|
| Single shop, one counter | Default. One owner account + cashier accounts. |
| Single shop, owner + staff | Owner account (all-branch), cashiers assigned to the default branch. |
| Two shops, one back office | Create Branch A/B; assign staff users to their branch; owner stays all-branch; stock transfers move goods between branches. |

---

## 3. Web / Self-Hosted Server — how multi-user works

The web deployment is the **multi-machine** answer: one server, any number of concurrent browsers (shop tills, back office, owner's laptop/phone on the LAN or over the internet).

```
┌── Till 1 (browser) ──┐
┌── Till 2 (browser) ──┤       HTTPS        ┌──────────────────────────┐
┌── Back office ───────┼──────────────────► │  Hono server (Docker)    │
┌── Owner's phone ─────┘   JWT (15 min) +   │  • tRPC routers (same as │
                           httpOnly refresh │    desktop — same rules) │
                           cookie (30 d)    │  • SQLite/LibSQL volume  │
                                            └──────────────────────────┘
```

- **Auth:** short-lived access JWT + rotating httpOnly refresh cookie; per-IP and per-account login throttling; account lockout after 5 failed attempts.
- **Same guard code:** the role hierarchy and branch filters live in `@tradebook/shared` routers, so desktop and web enforce identical rules.
- **Concurrency:** stock deductions are atomic SQL updates inside transactions, so two tills selling the same item simultaneously cannot oversell silently.

### LAN deployment (shop without internet)

```bash
# on the shop server / mini-PC
docker compose up -d          # serves on http://<server-ip>:3000
```
Set `JWT_SECRET` (32+ chars) and `CORS_ORIGIN=http://<server-ip>:3000` in `.env`. Tills open the address in any browser and log in. Everything stays inside the shop network.

### Internet deployment

Put the container behind a TLS reverse proxy (Caddy/nginx). HSTS is emitted automatically when `NODE_ENV=production`. See `docs/CLOUD_HOSTING_REQUIREMENTS.md`.

### Multi-branch on web

Identical model — branches are rows in the shared database, users are assigned (or all-branch). Two physical shops can share **one** server: Branch A tills log in with Branch A accounts, and each shop only sees its own stock, sales, customers, and expenses, while the owner dashboards aggregate across branches.

---

## 4. Choosing a deployment

| Need | Recommendation |
|------|----------------|
| One PC, offline, zero setup | **Desktop app** |
| Several tills / devices in one shop | **Web server on a LAN mini-PC** |
| Several shops, central reporting | **Web server (cloud or head-office)**, one branch per shop |
| Offline desktop now, web later | Desktop backups restore into the server volume — the schema is identical (both run the same migrations). |

## 5. Cloud Sync (Beta) — desktop as a live replica

Backup & Restore → **Cloud Sync** turns the desktop database into a LibSQL **embedded replica** of a remote libsql/Turso primary:

- **Reads** are always local (fast, work offline).
- **Writes** are forwarded to the cloud primary — creating invoices needs connectivity while sync is on.
- A background pull runs every 5 minutes (configurable), plus a "Sync Now" button.
- Setup: enter the `libsql://…` URL + auth token, save, restart the app. Disable any time — the local DB keeps all data.
- Two desktops pointed at the same primary see each other's data — this is the multi-shop/back-office topology without hosting the web server.

## 6. Current limitations (roadmap candidates)

- Delivery challans and recurring invoices are not yet branch-filtered (see audit finding B-3).
- Multi-branch managers see one branch at a time (by design, via the switcher); cross-branch aggregate dashboards for a *subset* of branches don't exist yet — only unrestricted users get all-branch aggregates.
- Cloud Sync is write-through: fully offline *writing* with later merge is not supported (that requires CRDT-style conflict handling).
