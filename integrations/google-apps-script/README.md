# No VPS: applications straight into a Google Sheet

> **Read this first — which Google account owns the data.**
>
> The spreadsheet is created by **whichever Google account runs the Apps Script
> deployment** (the "Execute as: Me" account). It is *not* chosen in `config.js`,
> and it has nothing to do with any Drive account connected to a chat tool.
>
> So decide now which inbox should own applications: e.g. `businessnesta24@gmail.com`.
> Log into **that** account in the browser, create the Apps Script project there,
> and deploy it from there. If you deploy from a personal account by mistake, the
> applications land in the personal Drive and the fix is to redeploy from the
> right account — `ADMIN_TOKEN` and the site config can stay the same.
>
> Also: `ADMIN_TOKEN` only gates the admin panel. It does **not** decide where the
> data goes. Nobody can read or change the Sheet without access to that Google
> account.
>
> **Confirming which account you are in:** open <https://myaccount.google.com> in
> the same browser. The email shown there is the account that will own the Sheet.
> The Apps Script page does not display it, so check it once before you deploy.

The site stays static (Vercel, Netlify, GitHub Pages, or even a plain folder). Applications are written to a Google Sheet in your Drive by Google Apps Script. No server to rent, no server to patch.

**What you lose:** the `/admin` panel's cookie login (it falls back to a token field), the CSV/backup buttons (the Sheet *is* the export — File → Download → CSV), and the server-side rate limiting. Google's own quotas apply instead.

**What you keep:** a unique random reference per application (`REF-7K2M-9QX4`, so nobody can infer how many applications exist), everything the applicant typed, and a `/track` page that reads live status from the Sheet.

---

## 1. Create the script

1. Go to <https://script.google.com> → **New project**.
2. Delete the sample code, paste the contents of `Code.gs` from this folder.
3. Rename the project to `Avenore Fund`.

## 2. Set the admin token

You are on the right screen (*Project Settings → Script properties*). **Leave the top `GCP project: Default` and the *Change project* button alone** — this app does not need a Google Cloud project.

Fill in **one** row:

| Property | Value |
|---|---|
| `ADMIN_TOKEN` | your own long password, 32+ random characters |

Then click **Save script properties** (the blue button). That is all.

**Generating the value:**

```bash
# macOS / Linux
openssl rand -hex 32
# Windows PowerShell
-join ((48..57) + (97..102) | Get-Random -Count 64 | % {[char]$_})
```

Or simply type a long passphrase with no spaces, e.g. `avenore-admin-9f3Kp2Lq7Rt5Xz`. Rules that matter:

- **No spaces.** Script properties keep them, but shells and copy-paste do not — avoid the trouble.
- **Avoid `=`, `&` and `+`** if you will ever put it in a URL. Hex is safest.
- **Same value** goes into the `/admin` panel on the site later. Store it in your password manager now — Google will not show it to you again in a readable way.

Do **not** put the admin token in the public `config.js`. It is typed into `/admin` at run time, never shipped with the site.

**Optional:** a second row, `SHEET_ID`, only if you want to use an existing spreadsheet. Get the id from the Sheet URL:

```
https://docs.google.com/spreadsheets/d/1AbCdEf...THIS_PART.../edit
```

Leave it out and the script creates a spreadsheet called *Avenore Fund — Applications* in your Drive the first time someone applies.

**What the two values look like when filled in:**

| Property | Value |
|---|---|
| `ADMIN_TOKEN` | `9f3ac41d2b8e70c5a6d84f1e3b92c077a8e5d6f4b1c2903e7d5a8f6b4c2e190a` |
| `SHEET_ID` *(optional)* | `1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789` |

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

The file is **`public/assets/js/config.js`** — in the repository that is
`public/` → `assets/` → `js/` → `config.js`. It is a plain text file; open it in any editor.

Change **one line** near the bottom — paste your `/exec` URL between the quotes:

```js
  API_BASE: "",
```
```js
  API_BASE: "https://script.google.com/macros/s/AKfycb.../exec",
```

A deployment already pointed at a script looks like this, and only that line changed:

```js
window.AVENORE_CONFIG = {
  API_BASE: "https://script.google.com/macros/s/AKfycby.../exec",
  ADMIN_MODE: "cookie"   // switched to "token" automatically
};
```

`ADMIN_MODE` does not need touching: the file detects that `API_BASE` is set and switches the admin page to token mode by itself. Leave everything else alone.

If you are editing on GitHub in the browser: open the file → pencil icon (**Edit**) → paste → **Commit changes**.

Then deploy the static site (`docs/`). When `API_BASE` is set, the static build includes the token-protected admin page and its script. Open `/admin` on a clean-URL host (such as Vercel), or `/admin.html` on a plain static host, and enter the same `ADMIN_TOKEN` saved in Script properties.

All submitted applications are listed newest first. If the admin page was already open when someone applied, press **Refresh** to load the new row. Open that row to move its status to the next stage; this updates only the application's status/history and does not remove the submission.

## 5. Verify

**Which account owns the data?** Open this URL in the browser, logged in as the
account you deployed from:

```
<your /exec URL>?path=health
```

If it answers `{"ok":true,"service":"avenore.fund (apps script)"}` the deployment is
alive — but it still does not say *whose* Drive. For that, check the Sheet:
go to <https://drive.google.com> with the *same* browser profile, search for
**Avenore Fund — Applications**. If it is there, that is the account receiving
applications; the file's owner is shown in **File → Share**.

On the deployed site:

1. Submit a test application → you get a reference like `REF-7K2M-9QX4`.
2. Open the spreadsheet in Drive → the row is there, with the phone number.
3. Open `/track`, enter the reference and the email you used → the stage ladder shows.
4. Open `/admin`, paste the same `ADMIN_TOKEN` → the application is listed.
5. Change its status to `approved`, then look at `/track` again.

From the command line:

```bash
# Apps Script backend: check the site, then the script itself
node scripts/check-deploy.js https://your-site.example.com \
  --api https://script.google.com/macros/s/AKfycb.../exec \
  --token <your ADMIN_TOKEN>
```

Expected output includes `API is running — avenore.fund (apps script)` and `Admin API — token accepted — N application(s) in the sheet`.

## Routes the script answers

The site talks to the script through `public/assets/js/api.js`, which maps each
page action to a route name. If you paste a **newer** `Code.gs`, all of these
work; older copies only know `apply`.

| Page | Route | What it does |
|---|---|---|
| `/apply` | `path=apply` | Writes one row to the **Applications** sheet, returns a random `REF-XXXX-XXXX` |
| `/funders` | `path=enquiry` | Writes one row to the **Enquiries** sheet, returns a random `REF-XXXX-XXXX` |
| `/track` | `path=track` | Read-only status lookup by reference + email or phone |
| `/admin` | `path=admin` | Lists applications (needs `ADMIN_TOKEN`) |
| `/admin` status buttons | `path=status` | Moves one application to a new stage (needs `ADMIN_TOKEN`) |
| health check | `path=health` | `{"ok":true,...}` |

Both sheets live in the same spreadsheet, created on the first submission.

## Which version is deployed?

Ask the deployment directly — open this in a browser:

```
<your /exec URL>?path=health
```

A current deployment answers:

```json
{"ok":true,"service":"avenore.fund (apps script)","version":"2",
 "routes":["apply","enquiry","track","admin","status"],"time":"..."}
```

- **`"version":"2"`** — current, all forms work.
- **No `version` field, or `"version":"1"`** — an older `Code.gs` is live. Paste
  the current file, then **Deploy → Manage deployments → pencil → Version: New
  version → Deploy**. The `/exec` URL does not change.

The site checks this for you: if a submission is refused with `Unknown path`, it
calls `?path=health` and prints exactly this diagnosis on the form, so nobody has
to open the Apps Script editor to find out.

`node scripts/check-deploy.js <site> --api <exec-url>` prints the same version
check as a line in its report.

## When a submission fails

Apps Script always answers **HTTP 200**, even when it is rejecting the request,
and it answers with an **HTML sign-in page** when the deployment is not public.
The site handles both: `api.js` turns them into readable messages on the form
instead of a dead button. In order of likelihood:

1. **"Who has access" is not `Anyone`.** Deploy → Manage deployments → edit →
   *Who has access: Anyone* → Deploy → **new version**.
2. **The old `Code.gs` is deployed.** A script from before the `apply` route
   existed answers `Unknown path`. Paste the current `Code.gs` and deploy a new
   version (same URL).
3. **The URL in `config.js` is the `/dev` one.** Use `/exec`.
4. **The script runs but writes nowhere.** The spreadsheet belongs to the
   Google account that deployed it — check `https://myaccount.google.com`, or
   set the `SHEET_ID` script property to the Sheet you actually read.

## How references are generated

Every new reference is `REF-XXXX-XXXX`, generated at random from an alphabet
that leaves out `0 O 1 I L` (so it survives being read over the phone):
`23456789ABCDEFGHJKMNPQRSTUVWXYZ`, 31 characters, 8 positions — about
8.5 × 10¹¹ combinations.

**Why not sequential:** a numbered reference (`AVN-2026-0002`) tells every
applicant how many applications the fund has received, in what order, and in
which year. A random code reveals none of that.

**Uniqueness is checked, not hoped for.** `newReference_()` collects every
reference already in the sheet and only returns a code that is not among them
(50 attempts, then a longer 12-character code). `LockService` serialises
concurrent submissions, so two applicants at the same moment cannot collide.
For 200 applications the chance of even a single retry is about
0.0000023% — and if it ever happened, it would simply be regenerated.

The sheet keeps an internal **`order`** column (arrival order) for the team;
it is never returned to applicants. Old `AVN-2026-0001`-style references stay
valid at `/track` — lookups match the stored string, not a format.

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
