# No VPS: applications straight into a Google Sheet

The site stays static (Vercel, Netlify, GitHub Pages, or even a plain folder). Applications are written to a Google Sheet in your Drive by Google Apps Script. No server to rent, no server to patch.

**What you lose:** the `/admin` panel's cookie login (it falls back to a token field), the CSV/backup buttons (the Sheet *is* the export — File → Download → CSV), and the server-side rate limiting. Google's own quotas apply instead.

**What you keep:** sequential references (`AVN-2026-0001`, `0002`, … one per application), everything the applicant typed, and a `/track` page that reads live status from the Sheet.

---

## 1. Create the script

1. Go to <https://script.google.com> → **New project**.
2. Delete the sample code, paste the contents of `Code.gs` from this folder.
3. Rename the project to `Avenore Fund`.

## 2. Set the admin token

**Project Settings (⚙) → Script properties → Add script property**

| Property | Value |
|---|---|
| `ADMIN_TOKEN` | a long random string — `openssl rand -hex 32` |

Optional: `SHEET_ID` if you want to use an existing spreadsheet instead of letting the script create one.

## 3. Deploy

**Deploy → New deployment → gear icon → Web app**

| Field | Value |
|---|---|
| Description | `avenore api` |
| Execute as | **Me** |
| Who has access | **Anyone** |

Click **Deploy**, approve the permissions prompt (it asks to read and write your spreadsheets), and copy the **Web app URL** — it looks like:

```
https://script.google.com/macros/s/AKfycb.../exec
```

That URL is your API. `GET <url>?path=health` should return `{"ok":true,...}`.

## 4. Point the site at it

Edit `public/assets/js/config.js`:

```js
window.AVENORE_CONFIG = {
  API_BASE: "https://script.google.com/macros/s/AKfycb.../exec",
  ADMIN_MODE: "token"
};
```

Then deploy the static site (`docs/`). Nothing else changes — the apply form, `/track` and `/admin` all work.

## 5. Verify

On the deployed site:

1. Submit a test application → you get a reference like `AVN-2026-0001`.
2. Open the spreadsheet in Drive → the row is there, with the phone number.
3. Open `/track`, enter the reference and the email you used → the stage ladder shows.
4. Open `/admin`, paste the same `ADMIN_TOKEN` → the application is listed.
5. Change its status to `approved`, then look at `/track` again.

From the command line:

```bash
node scripts/check-deploy.js https://your-site.example.com
```

(Pass `--token` only for a real server; with Apps Script the admin API takes `?token=` as a query parameter instead.)

## How references are generated

`nextReference_()` reads the sheet, finds the highest `AVN-<year>-NNNN` already used, and adds one. `LockService` serialises concurrent submissions, so two applicants at the same moment cannot receive the same number.

Deleting a test row does **not** cause a duplicate later — the sequence follows the highest existing number.

## Updating the script

Edit `Code.gs` in the Apps Script editor (or paste a new version), then **Deploy → Manage deployments → edit → Version: New version → Deploy**. The URL stays the same.

## Limits worth knowing

| Limit | Value |
|---|---|
| Script runtime per request | 6 minutes (a single application takes well under a second) |
| Cell limit per spreadsheet | 10 million — roughly 350,000 applications at this column count |
| Emails sent per day (if you add notifications) | 100 |
| Concurrent executions | 30 |

The Sheet is a normal Drive file: it can be shared, downloaded as CSV/Excel, and versioned by Drive. Back it up the same way you would any document — Drive → **File → Make a copy** before bulk edits.

## Security notes

- `Who has access: Anyone` is required for the public form to work. The script itself decides what each request may do: `apply` and `track` are open, `admin` and `status` require `ADMIN_TOKEN`.
- The token travels in the request body/query, so treat the deployed URL + token as secrets. Rotate the token in Script properties if it leaks; nothing else needs redeploying.
- Applicants can only read their own record: `/track` requires the reference **and** the email or phone used on the application.
