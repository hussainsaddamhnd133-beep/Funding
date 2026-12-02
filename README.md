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
| Portfolio | `/portfolio` | 12 sample ventures with sector filter, featured case study, stats |
| Fellowship | `/fellowship` | Paid fellowship, benefits, cohort, timeline, FAQs |
| Funders | `/funders` | Co-funding model, 12 partner logos, enquiry form |
| About | `/about` | Mission, story, principles, leadership, governance, contact |
| Apply | `/apply` | Working 3-step application with validation, draft saving, API submission |

Plus `404.html`, `robots.txt`, `sitemap.xml`, favicon and a brand sheet.

### Funding tracks

| Track | Ceiling | Instrument |
|---|---|---|
| Discovery | US$150,000 | Non-dilutive grant |
| Proof | US$650,000 | Grant + independent evaluation |
| Scale | US$3,500,000 | Blended grant + recoverable capital |
| Avenore Fellowship | US$50,000 stipend | Individual, no equity |

---

## Identity

Designed from scratch for this project:

- **Mark** — an “A” drawn as an open arch (the structure capital builds), with a brass crossbar representing the moment of proof.
- **Palette** — forest ink `#0C221C`, jade `#0E6B54`, brass `#C79A3D`, paper `#F7F3EA`, clay `#A9502C`.
- **Type** — Fraunces (display) + Inter (body/UI).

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

## Partner logos — important

The 12 funding-partner marks in `public/assets/logos/partners/` are **original placeholder brands** (Northline, Meridian, Solstice, Halcyon, Cedar, Atlas, Lantern, Vantage, Quorum, Kestrel, Harbour, Beacon). They exist so the partner wall looks finished without implying that a real company has endorsed this site.

Do **not** drop in real company logos (OpenAI, Google, Gates Foundation, etc.) unless there is a signed agreement permitting logo use — that is exactly the kind of claim that creates legal and reputational risk for a fund.

To swap in real partners later, either:

1. Replace each SVG in `public/assets/logos/partners/` keeping the same filename, or
2. Point the `<img src>` tags at your real assets and update the `alt` text.

The logo wall markup is reused on the home page, `/funders` and `/fellowship`.

---

## Sample content warning

This is a complete, production-quality build with **illustrative content**. Before going live, replace:

- Portfolio ventures, metrics and quotes (all fictional)
- Statistic counters (`$61M`, `74 ventures`, `11.8M people` reach)
- Leadership names/bios and the cohort list
- Partner logos (see above)
- Emails, phone numbers and office addresses
- Track ceilings, deadlines and panel dates

Impact numbers are labelled on-page as self-reported/sample where relevant. Keep that honesty when you swap in real figures.

The footer also carries a short “Demo site — content and partner marks are illustrative” line. Keep it while the content is sample, and remove it only once every partner, venture and statistic on the site is real.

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

- Server-side validation, field-length caps, honeypot and per-IP rate limiting (6 submissions/hour).
- Reference numbers are sequential per calendar year.
- `POST /api/enquiries` handles funder enquiries.
- Reading submissions: set `ADMIN_TOKEN` and call `GET /api/applications` with `Authorization: Bearer <token>`; otherwise use `npm run applications`.

```bash
ADMIN_TOKEN=choose-a-long-secret npm start
curl -H "Authorization: Bearer choose-a-long-secret" http://localhost:3000/api/applications
```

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

Environment variables:

| Variable | Default | Notes |
|---|---|---|
| `PORT` | `3000` | Server port |
| `HOST` | `0.0.0.0` | Bind address |
| `DATA_DIR` | `./data` | Where JSON records live |
| `ADMIN_TOKEN` | *(unset)* | Enables the read API |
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
  funders.html  about.html  apply.html  404.html
  robots.txt  sitemap.xml  favicon.svg
  assets/
    css/styles.css            Design system, ~880 lines
    js/main.js                Nav, drawer, reveals, counters, filters, accordions
    js/apply.js               3-step form, validation, draft, submission
    js/forms.js               Funder enquiry form
    img/                      8 generated editorial images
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
- Partner logos abhi placeholder brands hain. Real company ke logos sirf written permission ke baad lagayein; warna fund ke liye legal risk hota hai.
- Portfolio, team, stats sample hain — launch se pehle real data se replace karein.
