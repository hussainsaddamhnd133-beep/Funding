#!/usr/bin/env node
/**
 * Build a GitHub Pages friendly static copy of public/ into docs/.
 * - rewrites root-absolute links so the site works under /<repo>/
 * - keeps the source pages untouched
 */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const src = path.join(root, "public");
const out = path.join(root, "docs");

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true });

const pages = ["index", "programs", "portfolio", "fellowship", "funders", "about", "apply", "credits", "track", "404"];
const routes = ["programs", "portfolio", "fellowship", "funders", "about", "apply", "credits", "track"];

/* The banner is only honest when there is no backend at all. With API_BASE
   set in config.js the static copy talks to Google Apps Script and every form
   works, so claiming otherwise would be wrong. The Apps Script backend also
   supports the token-protected admin list and stage updates, so include that
   page in static builds only when it has a real backend to talk to. */
const usingAppsScript = /API_BASE\s*:\s*"[^"]+"/.test(
  fs.readFileSync(path.join(out, "assets/js/config.js"), "utf8")
);
if (usingAppsScript) pages.push("admin");

const banner = usingAppsScript ? "" : `<div style="background:var(--highlight);color:var(--ink);text-align:center;padding:.55rem 1rem;font:500 .78rem/1.45 Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">Static preview &middot; forms are not connected to a backend yet. Write to <a href="mailto:hello@avenore.fund" style="text-decoration:underline">hello@avenore.fund</a>.</div>`;

for (const name of pages) {
  const file = path.join(out, `${name}.html`);
  let html = fs.readFileSync(file, "utf8");

  // root-relative assets -> relative
  html = html.replace(/(src|href)="\/assets\//g, '$1="assets/');
  html = html.replace(/(src|href)="\/favicon\.svg/g, '$1="favicon.svg');

  // clean routes -> .html files
  html = html.replace(/href="\/(programs|portfolio|fellowship|funders|about|apply|credits|track)([^"]*)"/g, 'href="$1.html$2"');
  html = html.replace(/href="\/"/g, 'href="index.html"');

  // previews should never compete with the real domain in search
  if (name !== "admin") {
    html = html.replace('<meta name="viewport" content="width=device-width, initial-scale=1">',
      '<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="robots" content="noindex, nofollow">');
  }

  // be explicit that forms are not wired on a static host
  if (banner && (name === "apply" || name === "funders" || name === "track")) {
    html = html.replace('<a class="skip-link" href="#main">Skip to content</a>',
      `<a class="skip-link" href="#main">Skip to content</a>\n${banner}`);
  }

  fs.writeFileSync(file, html);
}

// Without Apps Script there is no API for the static admin page to use.
// When configured, admin.html stays protected by ADMIN_TOKEN on the backend.
if (!usingAppsScript) {
  for (const f of ["admin.html", "assets/js/admin.js"]) {
    fs.rmSync(path.join(out, f), { force: true });
  }
}

fs.writeFileSync(path.join(out, ".nojekyll"), "");
console.log("docs/ built from public/");
