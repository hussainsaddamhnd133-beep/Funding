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

Returns `201 { "ok": true, "reference": "AVN-2026-0001" }`.

A valid `phone` is **required** — it is both a contact route and one of the two keys a client can track with.

- Server-side validation, field-length caps, honeypot and per-IP rate limiting (6 submissions/hour).
- Reference numbers are sequential per calendar year.
- Every submission starts at status `received` and carries a `history` trail.

### Client tracking — `GET /api/track`

The applicant looks up their own file at **`/track`** (linked from the apply page). They need the reference **and** the email or phone they applied with.

```bash
curl "http://localhost:3000/api/track?ref=AVN-2026-0001&contact=asha@example.org"
curl "http://localhost:3000/api/track?ref=AVN-2026-0001&contact=%2B91%2098765%2043210"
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
| `POST /api/admin/status?ref=AVN-2026-0001` | Set status; body `{ "status": "approved", "note": "…" }` |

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

## Deployment

The app is one Node process serving static files + JSON storage.

- **Render / Railway / Fly / VPS:** `npm start` with `PORT` provided by the host.
- **File storage:** mount a persistent volume at `data/`, or swap `appendRecord()` in `server.js` for a database/Sheets/CRM call. For real volume, store applications in Postgres or Airtable rather than a JSON file.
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
    js/apply.js               3-step form, validation, draft, submission
    js/forms.js               Funder enquiry form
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
- Apply form live hai — data server par `data/applications.json` me save hota hai.
- Partner logos abhi provisional brand marks hain. Real company ke logos sirf written permission ke baad lagayein; warna fund ke liye legal risk hota hai.
- Portfolio, team aur stats ko launch se pehle team ke confirmed data se verify kar lein.
