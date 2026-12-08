# Avenore.fund

A funding-house website for **avenore.fund** — built as a deliberate blend of two reference models:

- **DIV Fund** (evidence-led grant tiers, cost-per-outcome thinking, transparent process, funder collaboration)
- **Soma Capital / Soma Fellows** (builder energy, dark editorial sections, portfolio proof, paid fellowship)

Everything — copy, identity, layout, imagery sourcing and application system — is original. No text, images or layout blocks were copied from either reference.

---

## Quick start

```bash
npm start          # http://localhost:3000
PORT=8080 npm start
```

No install step and no dependencies — the site runs on a small Node 18+ server (`server.js`).

Application data is written to `data/applications.json` when someone applies, and partner enquiries to `data/enquiries.json`. Both are gitignored.

```bash
npm run applications            # read submitted applications in the terminal
npm run applications -- --json  # machine-readable
npm run applications -- --track proof
```

---

## What's included

| Page | Route | Purpose |
|---|---|---|
| Home | `/` | Positioning, funding tracks, portfolio, fellowship, process, funding partners |
| Programs | `/programs` | Discovery / Proof / Scale detail, comparison table, fit + FAQs |
| Portfolio | `/portfolio` | 19 ventures with sector filter, featured case study, stats |
| Fellowship | `/fellowship` | Paid fellowship, benefits, cohort, timeline, FAQs |
| Funders | `/funders` | Co-funding model, 21 partner logos, enquiry form |
| About | `/about` | Mission, story, principles, leadership, governance, contact |
| Apply | `/apply` | Working 3-step application with validation, draft saving, API submission |
| Credits | `/credits` | How each photograph was made, and its licence |

Plus `404.html`, `robots.txt`, `sitemap.xml`, favicon and a brand sheet.

### Funding tracks

| Track | Ceiling | Instrument |
|---|---|---|
| Discovery | US$150,000 | Non-dilutive grant |
| Proof | US$650,000 | Grant + independent evaluation |
| Scale | US$7,000,000 | Blended grant + recoverable capital |
| Avenore Fellowship | US$50,000 stipend | Individual, no equity |

---

## Identity

Designed from scratch for this project:

- **Mark** — a faceted “A”: cream left face, lilac right face, butter crossbar. The two faces are the work and the evidence; the bar is the funding line that joins them. Drawn after the reference identities: DIV’s heavy condensed wordmark, Soma’s faceted crown mark.
- **Palette** — ink `#0D0D0D`, paper `#F6F3EA`, butter `#F0DD76`, grape `#5B4A8A`, lilac `#ECE7F4`. Taken from the two reference identities: DIV’s black-and-butter pairing, Soma’s grape accent.
- **Type** — Anton (condensed wordmark), Fraunces (display) + Inter (body/UI).

Files in `public/assets/logos/`:

```
avenore-mark.svg            app icon / square avatar
avenore-mark-light.svg      mark for dark surfaces
avenore-lockup.svg          horizontal logo, light backgrounds
avenore-lockup-light.svg    horizontal logo, dark backgrounds
avenore-brand-sheet.svg     one-page identity sheet
favicon.svg                 site icon (public root)
```

---

## Photography

Every photograph on the site is a real documentary or editorial photograph, not a generated image. The set is deliberately global — East and West Africa, South Asia, South-East Asia, Latin America, plus a London working session — and no image is reused between portfolio cards, so the site does not read as a single-country fund.

Sources:

- **Unsplash** (Unsplash License — commercial use, no attribution required, credited as good practice)
- **Unsplash+** — one image only (`logistics.jpg`); requires a paid subscription, **replace before launch**
- **Wikimedia Commons** — `health-nigeria.jpg` (Gavi / The Vaccine Alliance), `market.jpg` and `vendor.jpg` (President's Malaria Initiative). CC-licensed; check the file page for the exact licence and attribution wording before launch.

`/credits` lists every image with its source and licence. Two things to keep in mind:

- **Illustrative, not evidence.** People in these images are not employees, fellows or portfolio founders, and a pictured place is not necessarily one of our investments. Keep that wording if the image set changes.
- **Keep `/credits` online** and update it whenever an image is replaced.

The AI-generated images used in an earlier version of this site have been retired.

## Partner logos

The 21 marks in `public/assets/logos/partners/` — Northline, Meridian, Solstice, Halcyon, Cedar, Atlas, Lantern, Vantage, Quorum, Kestrel, Harbour and Beacon — are provisional brand marks created for this build, and are used across the home page, `/funders` and `/fellowship`.

Before the site is public, swap them for assets from signed partners:

1. Replace each SVG in `public/assets/logos/partners/`, keeping the same filename, or
2. Update the `<img src>` tags and `alt` text to point at your partner files.

Never publish a real company's logo (OpenAI, Google, Gates Foundation, etc.) unless a signed agreement permits logo use. An unapproved logo reads as an endorsement claim and creates legal and reputational exposure for the fund.

---

## Before publishing

The build is complete, but these details should be confirmed with the team so every figure and claim on the site is accurate:

- Partner logos, permissions and co-funding amounts
- Portfolio ventures, impact metrics and founder quotes
- Headline statistics (capital committed, ventures funded, countries, reach)
- Leadership names, bios and the fellowship cohort
- Office addresses, phone numbers and inboxes
- Track ceilings, deadlines and panel dates
- Registration, safeguarding and privacy pages required in your jurisdiction

Impact figures on the portfolio page are written as reported at milestone review. Keep that wording tied to real reviews once the data is replaced.

---

## Application API

The whole backend is one Node file with **zero dependencies** — `http`, `fs`, `path` and `crypto` from the standard library. No Supabase, Firebase, Postgres, ORM or npm packages. Data is JSON on disk.

`POST /api/applications`

```json
{
  "track": "proof",
  "name": "Asha Verma",
  "email": "asha@example.org",
  "country": "India",
  "role": "Co-founder",
  "project": "Neer Check",
  "summary": "A 90-second water test for village health workers.",
  "problem": "…40+ characters…",
  "solution": "…40+ characters…",
  "amount": "$150,000 – $650,000",
  "stage": "Pilot with real users",
  "reach": "1250",
  "evidence": "Internal pilot across 6 villages",
  "use_of_funds": "…30+ characters…",
  "consent_accuracy": true,
  "consent_privacy": true
}
```

Returns `201 { "ok": true, "reference": "REF-7K2M-9QX4" }` — random, never sequential.

A valid `phone` is **required** — it is both a contact route and one of the two keys a client can track with.

- Server-side validation, field-length caps, honeypot and per-IP rate limiting (6 submissions/hour).
- Reference numbers are sequential per calendar year.
- Every submission starts at status `received` and carries a `history` trail.

### Client tracking — `GET /api/track`

The applicant looks up their own file at **`/track`** (linked from the apply page). They need the reference **and** the email or phone they applied with.

```bash
curl "http://localhost:3000/api/track?ref=REF-7K2M-9QX4&contact=asha@example.org"
curl "http://localhost:3000/api/track?ref=REF-7K2M-9QX4&contact=%2B91%2098765%2043210"
```

| Case | Response |
|---|---|
| Reference + contact match | `200 { ok, application }` |
| No match | `404` |
| Missing `ref` or `contact` | `400` |
| More than 40 lookups / 15 min from one IP | `429` |

Phone matching ignores spaces, dashes and brackets (digits only, 6+ digits). The public view exposes only: reference, name, project, track, submitted date, `status`, `stage_index`, the stage list, `history`, `decision_note`. It never returns email, phone, notes, IP hash or user agent.

Stages, in order: `received → screening → review → interview → diligence → panel → approved | rejected`.

### Admin panel — `/admin`

Open `/admin` in a browser and paste `ADMIN_TOKEN`. The token is exchanged for a signed **HttpOnly session cookie** (8 hours) — it is never written to `localStorage`, and JavaScript on the page cannot read it.

**How the team tracks work in it**

1. **Pipeline strip** at the top: how many applications sit at each stage right now, as clickable bars. Click a stage to filter the table beneath it to that stage.
2. **Table**: every application, newest first. Search across name, email, phone, reference, project, country and organisation; filter by status; the per-stage count cards stay accurate across the whole store while filtered.
3. **Open any row** for the full record: contact details including phone, every free-text answer, consent flags, submission metadata, stage history, and a link to **preview the applicant's own tracking page** with their reference and email pre-filled.
4. **Move the file**: press a stage button and add a note. That writes `status` + `decision_note` + a `history` entry. The applicant sees the change on their next `/track` lookup — `approved` and `rejected` both show, with the note verbatim.
5. **Enquiries** are exposed through the same authenticated API (`/api/admin/enquiries`).

```bash
ADMIN_TOKEN=choose-a-long-secret npm start
curl -H "Authorization: Bearer choose-a-long-secret" http://localhost:3000/api/admin/applications
```

| Endpoint | Purpose |
|---|---|
| `POST /api/admin/login` | Body `{ "token": "…" }` → sets the session cookie |
| `GET /api/admin/session` | Who am I / how long is left |
| `POST /api/admin/logout` | Clears the cookie |
| `GET /api/admin/applications?q=&status=` | All applications, newest first, full records + per-stage counts |
| `GET /api/admin/enquiries` | All funder enquiries |
| `POST /api/admin/status?ref=REF-7K2M-9QX4` | Set status; body `{ "status": "approved", "note": "…" }` |

**Security model**

- The session cookie is `HttpOnly`, `SameSite=Strict`, `Secure` over HTTPS, and HMAC-SHA256 signed — rotating `ADMIN_TOKEN` invalidates every session.
- Signing out revokes that session server-side, so a copied cookie stops working immediately.
- Browser mutations also require the `X-Requested-With: avenore-admin` header and a same-origin `Origin`; a cross-site request gets `403`.
- Login is rate-limited: 8 wrong tokens per IP per 15 minutes, then `429` for the rest of the window.
- Token comparison is constant-time.
- `/admin` returns `404` when `ADMIN_TOKEN` is unset, and is served `no-store` with `noindex` and `X-Frame-Options: DENY`.
- Programmatic access still uses `Authorization: Bearer <token>`.
- Unknown statuses return `422`. `GET /api/applications` and `/api/enquiries` remain as bearer-token aliases for scripts (`npm run applications` reads the JSON directly).

For production: serve over HTTPS, use a long random `ADMIN_TOKEN` (`openssl rand -hex 32`), and consider putting `/admin` behind your host's IP allowlist or SSO as a second gate.

The apply form also:

- validates each step before moving on,
- saves a draft to `localStorage` and restores it,
- hides the funding-amount field for fellowship applications,
- builds a review screen before submission,
- shows the server-issued reference on success.

---

## Backups and export (no database)

Everything is plain JSON in `data/`. Three ways to get it out:

**From the admin panel** — the **CSV** and **Backup** buttons next to Refresh download the current data. Every submission is included, including phone numbers.

```bash
GET /api/admin/export              # applications.csv  (Excel-safe UTF-8 with BOM)
GET /api/admin/export/enquiries    # enquiries.csv
GET /api/admin/backup              # one JSON file with both collections
GET /api/admin/health              # is data/ writable, how many records, uptime
```

**From the command line** — `scripts/backup.js`:

```bash
node scripts/backup.js backup                 # data/backups/avenore-<stamp>.json
node scripts/backup.js backup --to ~/Dropbox  # or anywhere you already sync
node scripts/backup.js list                   # what snapshots exist
node scripts/backup.js export                 # applications.csv
node scripts/backup.js export --enquiries     # enquiries.csv
node scripts/backup.js restore <file> --yes   # put a snapshot back
```

`restore` always writes a `pre-restore-*.json` safety copy before overwriting anything, so a wrong restore is itself reversible.

**Recommended schedule:** a daily `node scripts/backup.js backup --to <your synced folder>` from cron, plus the panel's Backup button before any bulk cleanup. `data/backups/` is gitignored — back it up somewhere off the server, because a backup on the same disk is not a backup.

Reference numbers are derived from the highest number already used that year, so deleting a test application never causes a duplicate `AVN-` reference later.

---

## Deploying, and where the API lives

**Every API endpoint lives on the same domain as the website.** There is no separate backend URL to configure:

```
https://your-domain.com/api/track                     client tracking
https://your-domain.com/api/admin/login               admin sign-in
https://your-domain.com/api/admin/applications        admin list
https://your-domain.com/api/admin/status?ref=…        admin status change
https://your-domain.com/api/health                    uptime probe
```

The front-end calls `/api/...` relatively, so **the same build works at `localhost:3000`, on a subdomain, or on a bare domain** with no rebuild. Check any deployment with `https://your-domain.com/api/health` — `{"ok":true,…}` means the API is live.

### The one requirement: a disk that survives a deploy

Applications are JSON files in `DATA_DIR`. The host must keep that directory between deploys **and** be writable. That single fact decides which host you can use.

| Host | Works? | Why |
|---|---|---|
| **Render** (Web Service) | ✅ | `render.yaml` included: 1 GB disk mounted at `/var/data` |
| **Railway** | ✅ | Uses the `Dockerfile`; attach a volume at `/data` |
| **Fly.io** | ✅ | `fly.toml` included; create a volume first |
| **Hostinger — VPS** | ✅ | Full root: Node + nginx/systemd, data on the VPS disk |
| **Hostinger — Web/Cloud hosting (Web App)** | ✅ | Node 18–24 supported, deploy from GitHub or a ZIP. Set `DATA_DIR` to a folder inside your hosting space and take backups — see the note below |
| **Vercel** | ⚠️ **static only** | Serverless functions get a read-only filesystem (`/tmp` is wiped per request), so applications would be **silently lost**. `vercel.json` here deploys the marketing site only; the apply form and `/admin` are off. Use Vercel for the brochure site + a Render/Railway/Fly service for the API, or don't use Vercel for this project |
| **Netlify / GitHub Pages** | ⚠️ static only | Same reason |

### Render (recommended, ~5 minutes)

1. Push this branch, then in Render: **New → Blueprint**, pick the repo. It reads `render.yaml`.
2. It creates the service, a 1 GB disk at `/var/data`, and generates `ADMIN_TOKEN` and `IP_SALT`.
3. Copy the generated `ADMIN_TOKEN` from **Environment**, open `https://<your-app>.onrender.com/admin`, paste it.
4. Health check: `/api/health`. The panel footer shows where data is stored and warns if the disk is not writable.

### Railway

1. **New Project → Deploy from GitHub**. It detects the `Dockerfile`.
2. Add a **Volume** mounted at `/data`.
3. Variables: `ADMIN_TOKEN=<openssl rand -hex 32>`, `DATA_DIR=/data`, `TRUST_PROXY=1`.
4. Settings → **Generate Domain**, then open `/admin`.

### Fly.io

```bash
fly launch --no-deploy          # reads fly.toml
fly volumes create avenore_data --size 1
fly secrets set ADMIN_TOKEN=$(openssl rand -hex 32) IP_SALT=$(openssl rand -hex 16)
fly deploy
```
`TRUST_PROXY=1` and `DATA_DIR=/data` are already in `fly.toml`.

### Hostinger

**VPS, step by step.** In hPanel the VPS wizard asks for an OS, then a root password, then a hostname.

1. **OS template: Ubuntu 24.04 LTS.** (Debian 12 works identically; both get long security updates and have the widest guides. Avoid Alpine — no systemd — and avoid panels unless you want the extra surface.) The screenshot's *Plain OS* tab is the right place.
2. Pick the **KVM 2** plan or larger if you expect traffic: Node keeps ~80 MB resident, nginx ~10 MB, and the rest of the RAM is MySQL and the panel you are not using.
3. After the VPS is created, note the **IPv4 address**. In your domain's DNS, add an **A record**: `fund` → that IPv4 (or `@` for the bare domain). Wait 5–30 minutes; `ping fund.example.com` should answer with the VPS IP.
4. Open the **browser terminal** in hPanel (or `ssh root@<ip>`). Using a key instead of the password? `deploy/SSH-KEY.md` has the exact steps — generate on your laptop, paste only the `.pub` file into the VPS. Then run:

   ```bash
   apt-get update && apt-get install -y git
   git clone --branch arena/104da575-funding \
     https://github.com/hussainsaddamhnd133-beep/Funding.git /var/www/avenore
   bash /var/www/avenore/deploy/install.sh fund.example.com
   ```

5. The script ends by printing the **admin token** and the URLs. Open `https://fund.example.com/admin`, paste the token.
6. Backups: `crontab -e` and add

   ```
   15 2 * * * cd /var/www/avenore && /usr/bin/node scripts/backup.js backup --to /root/avenore-backups
   ```

   then copy `/root/avenore-backups` off the server now and then (hPanel → Files, or `scp`).

**The same install, scripted (recommended):**

```bash
sudo apt-get update && sudo apt-get install -y git
sudo git clone --branch arena/104da575-funding \
  https://github.com/hussainsaddamhnd133-beep/Funding.git /var/www/avenore
sudo bash /var/www/avenore/deploy/install.sh fund.example.com
```

`deploy/install.sh` installs Node 22, nginx and a hardened systemd service, generates `ADMIN_TOKEN` into `/etc/avenore.env` (mode 600), writes the nginx reverse proxy, opens the firewall and issues a free HTTPS certificate with certbot. It prints the admin token at the end and is safe to re-run to update the code.

Doing it by hand instead? The pieces are in `deploy/`:

| File | Goes to |
|---|---|
| `deploy/avenore.service` | `/etc/systemd/system/avenore.service` |
| `deploy/avenore.env.example` | `/etc/avenore.env` (then `chmod 600`) |
| `deploy/nginx.conf` | `/etc/nginx/sites-available/avenore` |

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now avenore
sudo ln -s /etc/nginx/sites-available/avenore /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d fund.example.com
```

Behind nginx set `TRUST_PROXY=1` (the installer does) so rate limits and Secure cookies see the real client over `X-Forwarded-For`. The service binds `127.0.0.1`, so the app is only reachable through nginx.

**On Web/Cloud hosting (Web App):** hPanel → **Create site → Web App → Import Git repository**. Framework: **Other**. Build: `npm install`. Start/entry file: `server.js`. Node 22. Add the same environment variables (`ADMIN_TOKEN`, `DATA_DIR`).

Two caveats on shared hosting: the app is **stopped when idle** and restarted on the next request (the first visit after a quiet spell is slower), and the disk is your hosting space rather than a mounted volume — so schedule `node scripts/backup.js backup --to <outside folder>` and keep copies off the server.

### No server at all — Google Sheets backend

If you would rather not rent or manage a VPS, the site can be fully static and
applications can go straight into a **Google Sheet in your Drive** via Google
Apps Script. Same form, same random references (`REF-7K2M-9QX4`, unique per
application and never sequential), same `/track` page and the same admin list — the storage is just a
spreadsheet.

```js
// public/assets/js/config.js
window.AVENORE_CONFIG = {
  API_BASE: "https://script.google.com/macros/s/AKfycb.../exec",
  ADMIN_MODE: "token"
};
```

Full setup: [`integrations/google-apps-script/README.md`](integrations/google-apps-script/README.md).
Deploy the static site anywhere (Vercel, Netlify, GitHub Pages, shared hosting).
Trade-offs: no CSV/backup buttons (the Sheet is the export), no server-side rate
limit (Google quotas apply), and the admin token travels with each request.

### Vercel

`vercel.json` builds the static site into `docs/` and serves it. That gives you the marketing pages, portfolio and photo credits — but **not** `/apply` submissions, `/api/track` or `/admin`, because there is no writable disk.

If you want the site statically hosted **and** a working application form, there are two supported options — do not edit URLs inside the page scripts:

1. **Google Sheets backend (recommended for a static host).** Deploy `integrations/google-apps-script/Code.gs` and put its `/exec` URL in `API_BASE` in `public/assets/js/config.js`. Every form on the site then posts straight to the Sheet. See below.
2. **Node server elsewhere.** Deploy this repo to Render/Fly (above) and set `API_BASE` in `config.js` to that site's origin (for example `https://avenore-api.onrender.com`) and add that origin to the CSP `connect-src` in `server.js` / your host's headers.

`public/assets/js/api.js` is the only file that knows how to reach either backend; the pages just call `AvenoreApi.post()` / `.get()`.

---

## Deployment

The app is one Node process serving static files + JSON storage.

- **Render / Railway / Fly / VPS:** `npm start` with `PORT` provided by the host.
- **File storage:** no database and no third-party service is needed. Applications live in `data/applications.json` on the server. Mount a persistent volume at `data/`, back it up on a schedule (see *Backups and export* below), and you are done. Writes are atomic (temp file + rename) and serialised per file, so two people submitting at the same moment cannot lose a record. If you ever outgrow it, every record exports to CSV and JSON — there is no lock-in.
- **Static-only hosts (GitHub Pages, Netlify):** the marketing pages work, but `/apply` needs the API. Point the form's `fetch` at your deployed API, or replace it with a hosted form endpoint.
- **HTTPS + real email:** connect `programs@avenore.fund` to a real inbox and add a notification email on new applications before launch.
- **Admin access:** serve `/admin` only over HTTPS, set a long random `ADMIN_TOKEN`, and rotate it if it is ever shared. Status changes write straight to `data/applications.json`.

Environment variables:

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `3000` | Server port |
| `HOST` | `0.0.0.0` | Bind address |
| `DATA_DIR` | `./data` | Where JSON records live |
| `ADMIN_TOKEN` | *(unset)* | Enables `/api/admin/*` and the `/admin` panel. Use `openssl rand -hex 32` |
| `ADMIN_SESSION_SECRET` | derived from `ADMIN_TOKEN` | Override only if you run several instances |
| `ADMIN_COOKIE_SECURE` | auto-detect | Set `1` to force `Secure` cookies behind a proxy that hides `X-Forwarded-Proto` |
| `IP_SALT` | `avenore` | Salt for hashed IPs |
| `TRUST_PROXY` | *(off)* | Set `1` **only** behind Render/Railway/Fly/nginx so rate limits use `X-Forwarded-For`. Off by default, because a spoofable header would let anyone bypass the limiter |

---

## When "the form does not submit"

Every form goes through `public/assets/js/api.js`, which is where 90% of these
problems are fixed. Work down this list — each step names the exact symptom.

| Symptom | Cause | Fix |
|---|---|---|
| Button does nothing, an inline red message appears under fields, URL has no `?` | Client-side validation stopped the submit (short summary, 15-char minimum, missing consent, etc.) | Fill the highlighted field. This never reaches the network. |
| "Google is asking for a sign-in, so the form backend is not public" | The Apps Script deployment's **Who has access** is not "Anyone" | Apps Script → Deploy → Manage deployments → edit → *Who has access: Anyone* → Deploy → new version |
| "The Apps Script deployment was not found (404)" | Wrong or truncated `API_BASE` in `public/assets/js/config.js` | Paste the full `/exec` URL (it ends in `/exec`, not `/dev`) |
| "Please complete the required fields" / "Unknown path" from the backend | A route mismatch: the site sent `/api/applications`, the script expects `path=apply` | Already fixed in `api.js` (`PATH_MAP`). Update `Code.gs` from this repo and redeploy a new version |
| "Could not reach the form backend" | Offline, blocked request, or the host is down | Reconnect and retry; the draft stays in the browser. The banner also offers a pre-filled email |
| Works on the server, fails on GitHub Pages / Netlify | That copy has `API_BASE` empty, so it posts to `/api/...` which does not exist there | Set `API_BASE` in `config.js` and rebuild (`node scripts/build-static.js`) |
| "The Apps Script deployment is an old copy" (site says this by itself) | The deployed `Code.gs` predates the route table — `?path=health` reports no `version` or `version: 1` | Paste the current `Code.gs`, then **Deploy → Manage deployments → Version: New version** (URL unchanged) |
| Applications submit but never appear | Different Google account deployed the script | Check `https://myaccount.google.com` in the same browser, or set `SHEET_ID` to the Sheet you actually read |

**Fastest verification, in one command:**

```bash
node scripts/check-deploy.js https://your-site.example.com \
  --api https://script.google.com/macros/s/AKfycb.../exec --submit
```

`--submit` sends one real application through the same endpoint the browser
uses and prints the reference it received. Delete that row afterwards.

---

## Project structure

```
server.js                     Node static server + application/enquiry API
package.json
data/                         Runtime JSON records (gitignored)
scripts/list-applications.js  CLI reader
public/
  index.html  programs.html  portfolio.html  fellowship.html
  funders.html  about.html  apply.html  credits.html  404.html
  robots.txt  sitemap.xml  favicon.svg
  assets/
    css/styles.css            Design system, ~880 lines
    js/main.js                Nav, drawer, reveals, counters, filters, accordions
    js/api.js                 One HTTP layer for both backends (route names, errors, timeouts)
    js/apply.js               3-step form, validation, draft, submission
    js/forms.js               Funder enquiry form
    js/track.js               Applicant status lookup
    js/admin.js               Admin panel (cookie session or Apps Script token)
    img/                      10 documentary photographs (credited at /credits)
    logos/                    Avenore identity + partner marks
```

---

## Accessibility & performance notes

- Skip links, semantic landmarks, labelled form fields, visible focus states.
- `aria-expanded` / `aria-controls` on menu and accordions; live regions for step and filter changes.
- `prefers-reduced-motion` disables ticker, reveals and counters.
- `noscript` fallback keeps reveal-on-scroll content visible without JavaScript.
- No frontend framework, no blocking scripts, lazy-loaded below-fold imagery, SVG logos.
- Security headers and a restrictive CSP are set in `server.js` (framing is intentionally allowed so the site works inside the Arena preview).

---

## Hinglish short note

Ye site DIV Fund aur Soma Capital/Soma Fellows ke **structure aur feel** se inspired hai, lekin saara content, logo, copy aur imagery original hai — kahin se copy-paste nahi.

- Funding support hi hamara core kaam hai: grant + evidence + scale-up support.
- Apply form live hai — data server par `data/applications.json` me save hota hai, aur agar `API_BASE` set hai to seedha Google Sheet me.
- Reference random hai (`REF-7K2M-9QX4`) — client ko pata nahi chalta kitne logon ne apply kiya hai.
- Form submit na hone ki wajah ab screen par hi likhi dikhti hai (Apps Script deploy "Anyone" par hai ya nahi, URL sahi hai ya nahi) — `assets/js/api.js` wo error lafzon me batata hai.
- Partner logos abhi provisional brand marks hain. Real company ke logos sirf written permission ke baad lagayein; warna fund ke liye legal risk hota hai.
- Portfolio, team aur stats ko launch se pehle team ke confirmed data se verify kar lein.
