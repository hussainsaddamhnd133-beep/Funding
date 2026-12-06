/* Avenore Fund — backend location.
 *
 * Leave API_BASE empty when the API runs on the same domain (VPS, Render,
 * Railway, Fly — anything running server.js). Requests go to /api/...
 *
 * Set API_BASE to a Google Apps Script URL when you want applications to go
 * straight into a Google Sheet with no server at all. Setup:
 *   integrations/google-apps-script/README.md
 *
 *   window.AVENORE_CONFIG = {
 *     API_BASE: "https://script.google.com/macros/s/AKfy.../exec"
 *   };
 */
window.AVENORE_CONFIG = {
  API_BASE: "",

  /* The Apps Script backend has no cookie sessions; it checks ADMIN_TOKEN on
     each admin request instead. The admin page asks for it and keeps it in
     sessionStorage only when API_BASE is set. */
  ADMIN_MODE: "cookie" // "cookie" (server.js) or "token" (Apps Script)
};
