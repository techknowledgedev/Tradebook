# TradeBook — Administrator Guide

**Audience:** the person who installs, configures, and maintains TradeBook for a business — the owner, the IT person, or the consultant deploying it.
**Applies to:** v3.2 (July 2026) — desktop (Electron/Windows) and self-hosted web (Docker/Hono).

For end-user features (billing, inventory, reports) see the [User Guide](https://techknowledgedev.github.io/tradebook/guide.html). For the licensing business model see `docs/commercial/COMMERCIAL_PLAN.md`.

---

## 1. Deployment options

| | Desktop | Web (self-hosted) |
|---|---|---|
| Install | NSIS installer (`TradeBook-3.x.0-x64.exe`) | Docker Compose |
| Database | SQLite file on the PC | SQLite/LibSQL file in a Docker volume (or `DATABASE_URL` to a libsql server) |
| Users | Local, session in Electron main process | JWT + httpOnly refresh cookie, multi-user concurrent |
| Offline | 100% offline | Server must be reachable; PWA shell caches offline |
| Mobile | — | Installable PWA (Android/iOS) |

---

## 2. First-run checklist (both platforms)

1. Log in with the default account — `admin` / `admin123` (web: whatever you set in `ADMIN_PASSWORD`).
2. **Change the admin password immediately** — Settings → Users → edit the admin user.
3. Create the **Owner** account for the proprietor, then individual accounts per staff member. Never share logins — the audit log is only useful if each person has their own account.
4. Fill in **Settings → Business Profile**: name, address, phone, GSTIN, Udyam/MSME number, bank details, logo. These print on every invoice.
5. Set invoice prefixes and numbering under **Settings → Invoice Settings** (per-branch prefixes supported).
6. Create **Branches** (if any) and assign users to them (see §4).
7. Configure **backups** (see §6) before entering real data.

---

## 3. Web server configuration

### 3.1 Quick start

```bash
git clone https://github.com/techknowledgedev/tradebook.git
cd tradebook
JWT_SECRET='<random 32+ chars>' ADMIN_PASSWORD='<strong password>' docker compose up -d --build
```

Open `http://localhost:3000`.

### 3.2 Environment variables

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `JWT_SECRET` | **Yes** (min 32 chars) | — (server refuses to start) | Signs access + refresh tokens. Rotate = everyone logs in again. |
| `ADMIN_PASSWORD` | Yes (compose enforces) | `admin123` (bare server) | Seed password for the first `admin` user (first run only). |
| `ADMIN_USERNAME` | No | `admin` | Seed username (first run only). |
| `ENCRYPTION_KEY` | Recommended (min 16 chars) | unset | AES-256-GCM encryption of stored API secrets (SMS/WhatsApp keys). Unset = plaintext + startup warning. |
| `CORS_ORIGIN` | Production: yes | `http://localhost:5173` | The exact origin your users browse to (e.g. `https://books.myshop.in`). |
| `DATABASE_URL` | No | `file:./data/tradebook.db` | LibSQL URL — file path or `libsql://…` remote. |
| `PORT` | No | `3000` | HTTP port. |
| `JWT_ACCESS_EXPIRY` / `JWT_REFRESH_EXPIRY` | No | `15m` / `30d` | Token lifetimes. The client silently refreshes the access token. |
| `NODE_ENV` | Production: `production` | — | Enables secure cookies + HSTS. |

Notes:

- **Login sessions are held in server memory.** Restarting the container signs everyone out (they just log in again). This is by design — no session table to leak.
- Rate limiting is built in: 10 attempts/IP and 5/username per 15 minutes on login.
- Request bodies are capped at 10 MB (logo uploads / attachments fit comfortably).

### 3.3 HTTPS (required for the mobile PWA)

Browsers only allow service workers (and therefore the installable PWA) on **HTTPS** or `localhost`. Put the container behind an HTTPS-terminating proxy (Caddy or nginx + certbot):

```
books.myshop.in  →  Caddy/nginx (TLS)  →  tradebook container :3000
```

- Set `CORS_ORIGIN=https://books.myshop.in` and `NODE_ENV=production`.
- Forward `X-Forwarded-For` from the proxy — audit-log origin IPs and login rate limiting rely on it.

### 3.4 Updating

```bash
git pull
docker compose up -d --build
```

Schema migrations run automatically on startup. The Docker volume `tradebook-data` survives rebuilds — **back up before major upgrades anyway** (§6).

---

## 4. Users, roles, and branches

### 4.1 Roles

| Role | Can do | Cannot do |
|---|---|---|
| **Owner** | Everything, including managing admins | — |
| **Admin** | Daily management: products, invoices, reports, users below them, settings | Manage/demote owners |
| **Cashier** | POS, sales, customers — operational work | Settings, users, backups, audit log |

Role checks are enforced in the tRPC backend (not just hidden UI), and the hierarchy prevents privilege escalation: an admin cannot edit an owner.

### 4.2 Branch scoping

Branch assignment happens in **Settings → Users** via checkboxes:

- **No branches ticked** → unrestricted (owners/admins) — sees "All branches", may focus one from the header switcher.
- **One branch** → fixed to that branch; all documents and stock are scoped to it.
- **Several branches** → a *branch set*: the header switcher moves the active branch within the set (each switch re-issues the session token, validated server-side).

Branch numbering: each branch can have its own invoice prefix so invoice numbers don't collide across branches.

### 4.3 Deactivating staff

Never delete users who have transaction history — **deactivate** them instead (Settings → Users → toggle active). Deactivated users can't log in but their name remains attached to their past invoices and audit entries.

---

## 5. Audit log

**Settings → Audit Log** records every create/update/delete with user, timestamp, before/after values, and (on web) origin IP + user agent. Use it for:

- Investigating stock or cash discrepancies (pair with Day Close variance history).
- Verifying who edited/voided an invoice.
- Post-incident review after staff turnover.

The log is append-only from the app's perspective; there is no UI to edit or delete entries.

---

## 6. Backups & recovery

### 6.1 Desktop

- **In-app:** Settings → Backup & Restore → Create Backup → produces a single `.tradebook-backup` file. Restore from the same panel.
- **Manual:** the entire database is one file — `%APPDATA%\@tradebook\desktop\tradebook.db`. Copy it (app closed) to back up; put it back to restore.
- **Auto-backup interval** is configurable under Settings → Preferences.
- **Cloud Sync (Beta):** Backup & Restore → Cloud Sync turns the local DB into an embedded replica of a remote libsql/Turso primary — reads stay local, writes forward to the cloud, background pull every 5 min. Requires restart to apply; writes need connectivity while enabled.

### 6.2 Web

- The in-app Backup panel works the same (downloads the backup file to the browser).
- Additionally snapshot the Docker volume from the host:

```bash
docker compose stop app
docker run --rm -v tradebook-data:/data -v "$PWD:/backup" alpine \
  tar czf /backup/tradebook-data-$(date +%F).tgz /data
docker compose start app
```

**Test your restore path once** before you need it.

---

## 7. Mobile PWA rollout (admin side)

What you need to do as the admin (users just "Add to Home screen"):

1. Serve the portal over **HTTPS** (§3.3) — without it there is no install prompt and no offline shell.
2. That's it — the manifest (`/manifest.webmanifest`), service worker (`/sw.js`), and icons ship inside the build.

Operational notes:

- The service worker never caches `/trpc` or `/auth` — business data and credentials are not stored on phones; only the app shell (code, icons) is cached.
- Updates deploy themselves: `sw.js` is served with `no-cache`, so phones pick up a new build on the next visit.
- Hashed assets get `immutable` cache headers — repeat loads on mobile data are cheap.
- Create dedicated user accounts (e.g. a cashier-level account) for staff phones; the owner's phone can use the owner account with the full dashboard.

---

## 8. Premium licensing administration

Premium features (quotations, barcode scanner, recurring invoices, advanced analytics, …) unlock via an RSA-signed license key pasted into **Settings → License**. Validation is offline (public key embedded in the app); an optional 30-day server re-check handles revocation.

Key administration happens in the **private** `tradebook-admin` project (never in this repo):

```powershell
powershell -File E:\D\tradebook-admin\start.ps1   # server :4000 + admin UI :5173
```

| Task | Where |
|---|---|
| Add a customer | Admin UI → Customers |
| Issue a key (features, seats, expiry) | Admin UI → Generate Key (optionally emails it) |
| Revoke / restore a key | Admin UI → Keys or Revoke |
| Seat enforcement | Automatic — app registers a machine fingerprint on activation; extra machines beyond `seats` are refused |

Rules that keep this safe:

- The **RSA private key** lives only on your machine (`data/private.pem`, sourced from `E:\Git\tradebook-license-PRIVATE.pem`). It must never enter this repository.
- Offline grace: if the license server is unreachable, customer apps keep working (advisory check, 30-day grace).
- No refunds after activation — keys work offline indefinitely (see COMMERCIAL_PLAN §8).

---

## 9. Troubleshooting

### Desktop won't start / crashes

1. Check the error log: `%APPDATA%\@tradebook\desktop\error.log`
   (Win+R → `%APPDATA%\@tradebook\desktop`)
2. Reinstall cleanly: uninstall via Settings → Apps, delete `error.log` (optional), run the latest installer. The database is **not** removed by uninstalling.
3. If the DB is corrupted, restore the latest `.tradebook-backup` or a copy of `tradebook.db`.

### Web login problems

| Symptom | Likely cause | Fix |
|---|---|---|
| "Too many login attempts" | Rate limiter (10/IP/15 min) | Wait 15 min; check for a misbehaving client |
| "Account temporarily locked" | 5 failed logins for that username | Wait 15 min or investigate who's guessing |
| Everyone logged out at once | Server restarted (in-memory sessions) | Expected — users log in again |
| Login works, API calls fail with CORS errors | `CORS_ORIGIN` mismatch | Set it to the exact browsing origin (scheme + host + port) |
| Server refuses to start | `JWT_SECRET` missing/short | Set a 32+ char secret |

### PWA won't install on phones

- The site must be HTTPS (or localhost). Check the padlock.
- iOS: only Safari can add to Home Screen (iOS 16.4+ for full support).
- A previously installed old version may hold an old service worker — reopen the app once (updates apply on next launch) or clear site data.

### "Secrets stored unencrypted" warning in server logs

Set `ENCRYPTION_KEY` (16+ chars) and re-save the SMS/WhatsApp credentials in Settings so they are re-written encrypted.

---

## 10. Security hardening checklist

- [ ] Default admin password changed (desktop) / strong `ADMIN_PASSWORD` set (web)
- [ ] One account per human; cashiers get the Cashier role, not Admin
- [ ] `JWT_SECRET` ≥ 32 random chars, stored only in server env
- [ ] `ENCRYPTION_KEY` set before entering SMS/WhatsApp API keys
- [ ] HTTPS in front of the web portal; `NODE_ENV=production`; `CORS_ORIGIN` exact
- [ ] Proxy forwards `X-Forwarded-For` (audit origin + rate limiting)
- [ ] Backups scheduled and a restore tested
- [ ] Departed staff **deactivated** promptly
- [ ] RSA license private key kept out of the repo and off shared machines
