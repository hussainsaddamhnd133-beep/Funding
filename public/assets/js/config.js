/* ============================================================
   Avenore Fund — backend location
   ============================================================

   TWO WAYS TO RUN THIS SITE

   1. With server.js (VPS, Render, Railway, Fly, Hostinger VPS)
      Leave API_BASE empty. The site calls /api/... on its own domain.

   2. With Google Apps Script (no server at all)
      Paste your Web app URL below, and change ADMIN_MODE to "token".

        https://script.google.com/macros/s/AKfycb.../exec

   Full setup: integrations/google-apps-script/README.md
   ============================================================ */

window.AVENORE_CONFIG = {
  /* "" for server.js, or the Apps Script /exec URL */
  API_BASE: "https://script.google.com/macros/s/AKfycbyuxDV7fnv50JcExrWFwaGVEevXRbQM7W2x3XOgen6A6Kbt7CGlFn75o5OdjU8jYjGP1g/exec",

  /* "cookie"  — server.js: signing in sets an HttpOnly session cookie
     "token"   — Apps Script: the ADMIN_TOKEN is sent with each admin request
     Use "token" whenever API_BASE is set. */
  ADMIN_MODE: "cookie"
};

/* ------------------------------------------------------------
   Nothing below needs editing.
   ------------------------------------------------------------ */

/* If API_BASE is set, switch the admin page to token mode automatically,
   so a half-finished edit cannot leave you with a panel that never loads. */
(function () {
  var cfg = window.AVENORE_CONFIG || {};
  if (cfg.API_BASE && String(cfg.API_BASE).trim() !== "") {
    cfg.ADMIN_MODE = "token";
  }
})();
