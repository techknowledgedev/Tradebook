# TradeBook — Cloud Hosting Requirements & Platform Guide

> **Last updated:** June 2026  
> **Applies to:** Web / Self-hosted deployment (Docker + Hono server)  
> **Does NOT apply to:** Desktop (Electron) — that runs fully offline

---

## 1. Application Architecture (What Needs Hosting)

```
┌─────────────────────────────────────────────┐
│             Single Docker Container          │
│                                             │
│   React SPA (bundled → served as static)   │
│          +                                  │
│   Hono HTTP server (Node.js 20, port 3000) │
│          +                                  │
│   tRPC API layer (same process)            │
│          +                                  │
│   SQLite file DB  ──► Docker volume         │
└─────────────────────────────────────────────┘
```

The entire app ships as **one Docker container** (`Dockerfile` in repo root).  
Static frontend assets (React build) are served by the same Hono process.  
No separate database server is needed for SQLite mode (default).

---

## 2. Minimum Hardware Requirements

### For a Single Business (1–5 concurrent users)

| Resource | Minimum | Recommended |
|---|---|---|
| vCPU | 0.5 vCPU | 1 vCPU |
| RAM | 256 MB | 512 MB |
| Storage | 2 GB | 5 GB |
| Bandwidth | 10 GB/month | 50 GB/month |
| OS | Linux (Alpine/Ubuntu) | Linux (Ubuntu 22 LTS) |

### For SaaS / Multi-Tenant (10–50 businesses, each with own instance)

| Resource | Per Instance | Fleet of 10 |
|---|---|---|
| vCPU | 0.25 vCPU | 2.5 vCPU shared |
| RAM | 128–256 MB | 2.5 GB total |
| Storage | 2 GB | 20 GB total |

> **Note:** SQLite is single-writer. For >10 concurrent users per instance, switching to PostgreSQL (via `DATABASE_URL=postgresql://...`) is strongly recommended.

---

## 3. Minimum Software Requirements

| Component | Version | Notes |
|---|---|---|
| Docker | 24+ | Required for containerised deployment |
| Docker Compose | v2.x | Optional, included in `docker-compose.yml` |
| Node.js (inside image) | 20 LTS Alpine | Pre-baked in `Dockerfile` |
| OS kernel | Linux 5.x+ | Any VPS/container OS |

**No managed database server required** for SQLite mode.  
**PostgreSQL 15+** required only if switching `DATABASE_URL` to Postgres.

---

## 4. Network & Domain Requirements

| Item | Needed | Notes |
|---|---|---|
| Public IP / hostname | ✅ Yes | To reach the app from browsers |
| Custom domain | Optional | e.g., `app.yourbusiness.com` |
| SSL/TLS certificate | ✅ Yes (production) | Free via Let's Encrypt (Caddy/Nginx) |
| Open port | 3000 (or 80/443) | Reverse proxy to 3000 recommended |
| CORS_ORIGIN env var | ✅ Yes | Set to your actual domain in production |

**Recommended setup:** Put a reverse proxy (Caddy or Nginx) in front of the container to handle HTTPS termination. Caddy handles Let's Encrypt automatically.

---

## 5. Environment Variables Required

```env
NODE_ENV=production
PORT=3000
DATABASE_URL=file:./data/tradebook.db   # or postgresql://...
JWT_SECRET=<random 64-char string>       # REQUIRED, keep secret
JWT_ACCESS_EXPIRY=15m
JWT_REFRESH_EXPIRY=30d
ADMIN_USERNAME=admin
ADMIN_PASSWORD=<strong password>         # Change on first login
CORS_ORIGIN=https://yourdomain.com       # Set to actual domain
```

---

## 6. Backup Requirements

| What | How Often | Method |
|---|---|---|
| SQLite database file | Daily | Volume snapshot or `sqlite3 .backup` |
| Docker volume | Weekly | Cloud provider snapshot |
| `.env` secrets | Once (setup) | Store in password manager |

SQLite DB path inside container: `/app/data/tradebook.db`  
Mounted to Docker volume `tradebook-data` (see `docker-compose.yml`)

---

## 7. Scaling Considerations

| Stage | Users | Architecture |
|---|---|---|
| Single tenant (1 biz) | 1–10 | Single container + SQLite |
| Small SaaS (10–50 tenants) | Up to 500 total | One container per tenant, SQLite per tenant |
| Medium SaaS (50+ tenants) | 500–5000 | Shared Postgres DB, multi-tenant schema, load balancer |
| Large SaaS | 5000+ | Kubernetes, managed DB (PlanetScale/Neon/Supabase) |

For the current app design (one DB per deployment), the **one-container-per-tenant** model works well and keeps costs very low.

---

## 8. Estimated Monthly Traffic & Resource Usage

For a typical small Indian business using TradeBook daily:

| Metric | Estimate |
|---|---|
| Requests/day | ~500–2,000 |
| DB size after 1 year | ~50–200 MB (SQLite) |
| Bandwidth/month | ~2–10 GB |
| Average response time | <50ms (SQLite, same process) |

---

## 9. Hosting Platform Recommendations

Sorted by **cost** (cheapest first), best fit for Indian businesses and self-hosters.

---

### Tier 1 — Free / Almost Free (Best for Solo Devs, Demo, Testing)

#### 🥇 Fly.io Free Tier
| | |
|---|---|
| **Cost** | Free (up to 3 shared VMs, 3 GB storage) |
| **vCPU/RAM** | 1 shared vCPU, 256 MB RAM |
| **Region** | Singapore (sin) — closest to India |
| **Docker** | Native — deploy directly with `fly launch` |
| **Persistent Storage** | Fly Volumes (1 GB free) |
| **HTTPS** | Automatic (free) |
| **Best for** | Demo deployments, single-user testing |
| **Deploy command** | `fly launch --dockerfile Dockerfile` |
| **URL** | https://fly.io |

> ⚠️ Free tier requires a credit card but charges $0 for small apps. Sleep after inactivity.

---

#### 🥈 Railway.app Starter Plan
| | |
|---|---|
| **Cost** | $5 credit/month free → ~$0–$3/month for this app |
| **vCPU/RAM** | Up to 8 vCPU, 8 GB RAM (usage-based billing) |
| **Region** | ap-southeast-1 (Singapore) |
| **Docker** | Auto-detects `Dockerfile` |
| **Persistent Storage** | Volume (included) |
| **HTTPS** | Automatic subdomain HTTPS |
| **Best for** | Smallest paid production deployment |
| **URL** | https://railway.app |

---

#### 🥉 Render Free Tier
| | |
|---|---|
| **Cost** | Free web service (sleeps after 15 min idle) |
| **vCPU/RAM** | 0.1 vCPU, 512 MB RAM |
| **Persistent Storage** | Disks from $0.25/GB/month |
| **HTTPS** | Automatic |
| **Best for** | Demo/dev only — sleeps in free tier |
| **URL** | https://render.com |

---

### Tier 2 — Budget VPS (Best for Production, ₹200–₹800/month)

#### 🏆 Hetzner Cloud — **Overall Best Value**
| | |
|---|---|
| **Cost** | **€3.29/month (~₹300)** for CX11 (1 vCPU, 2 GB RAM, 20 GB SSD) |
| **Region** | Closest: Singapore (coming soon) / Falkenstein, Germany |
| **Docker** | Manual install (5 min setup) |
| **HTTPS** | Use Caddy (free Let's Encrypt) |
| **Bandwidth** | 20 TB/month included |
| **Best for** | Best price-to-performance in the world |
| **Recommended plan** | CX11: €3.29/mo — runs 3–5 TradeBook instances |
| **URL** | https://hetzner.com/cloud |

**Quick deploy on Hetzner CX11:**
```bash
# On fresh Ubuntu 22 VPS
apt install docker.io docker-compose-v2 -y
git clone <your-repo> /app && cd /app
cp .env.example .env && nano .env  # fill secrets
docker compose up -d
# Add Caddy for HTTPS
```

---

#### DigitalOcean Droplet
| | |
|---|---|
| **Cost** | **$4/month (~₹330)** for Basic Droplet (512 MB RAM, 1 vCPU, 10 GB SSD) |
| **Region** | Bangalore (BLR1) — best for Indian users |
| **Docker** | 1-click Docker Droplet image |
| **HTTPS** | Use Caddy or DigitalOcean App Platform |
| **Bandwidth** | 500 GB/month included |
| **Best for** | Easiest VPS for beginners, Bangalore region |
| **URL** | https://digitalocean.com |

---

#### Vultr High Performance
| | |
|---|---|
| **Cost** | **$2.50/month (~₹210)** for 512 MB / 1 vCPU / 10 GB SSD |
| **Region** | Mumbai — lowest latency for India |
| **Docker** | Manual install |
| **Bandwidth** | 500 GB/month |
| **Best for** | Cheapest option with Mumbai region |
| **URL** | https://vultr.com |

---

#### Linode (Akamai Cloud)
| | |
|---|---|
| **Cost** | **$5/month (~₹420)** for Nanode 1 GB RAM, 1 vCPU, 25 GB SSD |
| **Region** | Mumbai, Chennai |
| **Docker** | Docker Marketplace image |
| **Best for** | Reliable, good Indian datacenter options |
| **URL** | https://linode.com |

---

### Tier 3 — Indian Cloud Providers (INR billing, GST invoices)

#### Hostinger VPS (India)
| | |
|---|---|
| **Cost** | **₹279/month** for KVM1 (1 vCPU, 4 GB RAM, 50 GB NVMe) |
| **Region** | Mumbai, Delhi |
| **Docker** | Manual install |
| **HTTPS** | Caddy/Nginx |
| **GST Invoice** | ✅ Yes |
| **Best for** | Indian businesses needing INR billing + GST invoice |
| **URL** | https://hostinger.in |

---

#### BSNL/NIC / Meghraj (Government Cloud)
| | |
|---|---|
| **Cost** | ₹500–₹2,000/month (varies, approval process) |
| **Region** | India-only datacenters |
| **Best for** | Government/PSU deployments needing data residency |
| **URL** | https://meghraj.nic.in |

---

#### AWS Lightsail (India region)
| | |
|---|---|
| **Cost** | **$3.50/month (~₹295)** for 512 MB RAM, 1 vCPU, 20 GB SSD |
| **Region** | Mumbai (ap-south-1) |
| **Docker** | Lightsail Container Service or manual install |
| **GST Invoice** | ✅ Yes (AWS India entity) |
| **Best for** | Businesses already using AWS, need GST compliance |
| **URL** | https://aws.amazon.com/lightsail |

---

### Tier 4 — Container Platforms (PaaS, zero-ops)

#### Google Cloud Run
| | |
|---|---|
| **Cost** | **~$0–$5/month** for low traffic (pay per request) |
| **Region** | Mumbai (asia-south1) |
| **Docker** | Push image to Artifact Registry → deploy |
| **HTTPS** | Automatic |
| **Persistent Storage** | ⚠️ Stateless — needs Cloud SQL or GCS for SQLite; use Postgres |
| **Best for** | Very low traffic or burst workloads |
| **URL** | https://cloud.google.com/run |

> ⚠️ Cloud Run is **stateless** — SQLite won't persist between requests. Use `DATABASE_URL=postgresql://` with Cloud SQL or Neon DB.

---

## 10. Recommended Setup by Use Case

### A — Single Business, Self-Hosted (Owner Runs Their Own Server)
**→ Hetzner CX11 (€3.29/mo) + Caddy**

```
Cost: ~₹300/month
Setup time: 30 min
Persistence: Docker volume on SSD
Backup: Hetzner volume snapshots
```

### B — SaaS: Sell TradeBook Hosting to Businesses (10–50 clients)
**→ Hetzner CX21 (€5.39/mo, 2 vCPU, 4 GB RAM) + Docker Compose multi-stack**

```
Cost: ~₹500/month for entire fleet
Each client: isolated container + isolated SQLite volume
Reverse proxy: Caddy with per-client subdomain (client1.yourapp.com)
Backup: Automated nightly SQLite dump to Backblaze B2
```

### C — Small Indian Business, Needs GST Invoice
**→ Hostinger VPS India (₹279/mo) or AWS Lightsail Mumbai ($3.50/mo)**

### D — Developer / Demo / Testing
**→ Fly.io Free Tier or Railway $5 free credit**

---

## 11. Caddy Reverse Proxy Config (Recommended for HTTPS)

```caddyfile
# /etc/caddy/Caddyfile
app.yourdomain.com {
    reverse_proxy localhost:3000
}
```

Caddy auto-provisions Let's Encrypt SSL. No manual certificate management needed.

---

## 12. Estimated Total Monthly Cost Summary

| Scenario | Platform | Monthly Cost (INR) |
|---|---|---|
| Demo / dev | Fly.io Free | ₹0 |
| Single business (self-host) | Hetzner CX11 | ~₹300 |
| Single business (India billing) | Hostinger KVM1 | ₹279 |
| Single business (AWS Mumbai) | AWS Lightsail | ~₹295 |
| 10 client SaaS fleet | Hetzner CX21 | ~₹500 |
| 50 client SaaS fleet | Hetzner CX31 (4 vCPU, 8 GB) | ~₹800 |
| Enterprise (Postgres + LB) | Hetzner + Managed DB | ~₹2,500 |

---

## 13. Database Upgrade Path (SQLite → PostgreSQL)

When traffic exceeds ~10 concurrent users per instance, migrate to Postgres:

1. Change `DATABASE_URL` in `.env`:
   ```env
   DATABASE_URL=postgresql://user:pass@host:5432/tradebook
   ```

2. Cheap managed Postgres options:
   | Provider | Cost | Region |
   |---|---|---|
   | **Neon** (serverless) | Free tier / $19/mo | Multiple |
   | **Supabase** | Free tier / $25/mo | ap-south-1 (Mumbai) |
   | **Railway Postgres** | ~$5/mo usage-based | Singapore |
   | **Hetzner managed DB** | €9.90/mo | EU only |

3. The app code already supports Postgres via `@libsql/client` — just change the URL.

---

## 14. Security Checklist for Production Deployment

- [ ] Change `ADMIN_PASSWORD` from default `admin123`
- [ ] Set `JWT_SECRET` to a random 64-character string
- [ ] Set `CORS_ORIGIN` to your exact domain (not `*`)
- [ ] Enable HTTPS (Caddy or Nginx + Let's Encrypt)
- [ ] Enable Docker volume backups (daily)
- [ ] Set up a firewall — expose only ports 80 and 443
- [ ] Use a non-root Linux user to run Docker
- [ ] Set `NODE_ENV=production`
- [ ] Rotate JWT secret after any suspected breach

---

*Generated for TradeBook v3.0 — June 2026*
