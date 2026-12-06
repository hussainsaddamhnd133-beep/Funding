# Free hosting — what actually works

This app stores applications as JSON files on disk. **The host must keep that disk between deploys.** That single requirement rules out most free tiers, so here is the honest comparison.

## The short version

| Option | Cost | Real disk? | Verdict |
|---|---|---|---|
| **Oracle Cloud Always Free** | $0 forever | ✅ 200 GB block storage | **Best free option.** A real VPS, free for the life of the account |
| **Google Cloud e2-micro** | $0 (one VM, limited regions) | ✅ 30 GB standard disk | Works, but needs a card and a US region |
| **Render free** | $0 | ❌ ephemeral | **Do not use for applications** — data is wiped on redeploy, restart or spin-down |
| **Vercel / Netlify / GitHub Pages** | $0 | ❌ read-only or static | Static site only; no `/api` |
| **Railway** | $5 trial credit, then paid | ✅ with a volume | Fine, not free |
| **Hostinger VPS** | ~$5–8/month (cheaper on a long term) | ✅ | **Most reliable.** What `deploy/install.sh` is built for |

For a funding site holding real names, emails and phone numbers, a host that can silently delete the data is worse than paying a few hundred rupees a month. If the budget is truly zero, use Oracle.

## Oracle Cloud Always Free — step by step

Free for the life of the account, in your **home region** (you pick it at sign-up and cannot change it — choose the one closest to your applicants).

**What you get (2026 limits):** 2 OCPU / 12 GB Arm (Ampere A1), or up to two smaller VMs; 200 GB of block storage total; 10 TB outbound traffic a month. Sign-up needs a card for identity verification — Always Free resources are not charged.

1. Create the account at `cloud.oracle.com`, pick your home region.
2. **Compute → Instances → Create instance.**
   - Image: **Ubuntu 24.04**
   - Shape: **VM.Standard.A1.Flex** (Ampere) — 1 OCPU / 6 GB is plenty. You produce an SSH key pair here; download the **private** key.
3. Open the instance, copy its **public IP**.
4. **Networking → VCN → Security List → Add ingress rule:** allow TCP 80 and 443 from `0.0.0.0/0`. (Port 22 is already open.)
5. Point your domain's A record at that IP.
6. SSH in and install:

   ```bash
   ssh -i ~/Downloads/ssh-key-2026-12-06.key ubuntu@<public-ip>
   sudo apt-get update && sudo apt-get install -y git
   sudo git clone --branch arena/104da575-funding \
     https://github.com/hussainsaddamhnd133-beep/Funding.git /var/www/avenore
   sudo bash /var/www/avenore/deploy/install.sh your-domain.com
   ```

   The installer prints the admin token at the end.

**Three caveats worth knowing before you commit:**

- **Idle instances can be reclaimed.** Oracle may reclaim a VM if, over 7 days, CPU, network and memory use all stay under 20%. A low-traffic site sits well under that. Keep `node scripts/backup.js backup` running daily and copy the files somewhere else — this is not optional on a free tier.
- **Capacity shortages.** "Out of host capacity" is common for free Arm shapes. Try another availability domain, or a different home region on a new account.
- **No SLA and no support tickets** on an Always Free account.

## Google Cloud e2-micro (alternative)

One `e2-micro` VM is free forever, but only in `us-west1`, `us-central1` or `us-east1`, with a 30 GB standard disk. Same install steps as above. Latency from India to the US is noticeable for a form submission, but it works. Requires a card.

## If you use a free VM, automate the backups

The whole point of the free tier is that someone else can take the machine away. Run this daily:

```bash
crontab -e
```
```
15 2 * * * cd /var/www/avenore && /usr/bin/node scripts/backup.js backup --to /root/avenore-backups
30 2 * * * find /root/avenore-backups -name '*.json' -mtime +30 -delete
```

Then copy `/root/avenore-backups` off the server weekly (hPanel / `scp` / your own machine). A backup on the same disk is not a backup.

## "Can I host this without a VPS at all?"

Strictly: **no.** The app is a Node process that writes files to disk, and no serverless or
shared-static platform gives you that for free. Anything that claims to will lose your
applications on the next deploy.

But the closest thing to "no server to manage" is still cheap and easy:

| What you want | Do this | Effort |
|---|---|---|
| No SSH, no server admin | **Render Starter ($7/mo) + 1 GB disk** | Click a few buttons; `render.yaml` in this repo already describes it |
| No monthly bill | **Oracle Always Free** (see above) | ~20 minutes once, then it behaves like a normal VPS |
| Already have cPanel/shared hosting with Node support | Hostinger Web App, entry file `server.js` | Upload or connect GitHub, set `DATA_DIR`, done |
| Just want to show the site to someone | static build (`docs/`) on Vercel/Netlify | Free, but the apply form and `/admin` do not work |

Whatever you pick, verify it in one command — no SSH needed:

```bash
node scripts/check-deploy.js https://your-domain.com --token <ADMIN_TOKEN>
```

It checks the site, `/api/health`, the apply and tracking pages, HTTPS, the admin API and —
the one that matters — whether the data directory is actually writable and permanent.

## When to stop being free

Move to a paid VPS (~$5–8/month) once any of these is true:

- you are actually reviewing applications (real people's data),
- you need the site to be up on the first click, with no cold start,
- you need someone to answer when it breaks.

At that point the migration is a `git clone` and the same `deploy/install.sh`.
