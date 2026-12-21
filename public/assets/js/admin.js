/* Avenore Fund — application admin panel */
(function () {
  "use strict";

  var CSRF = { "X-Requested-With": "avenore-admin" };
  var CFG = window.AVENORE_CONFIG || {};
  var API_BASE = (CFG.API_BASE || "").replace(/\/+$/, "");
  var TOKEN_MODE = Boolean(API_BASE) || CFG.ADMIN_MODE === "token";
  var TOKEN_KEY = "avenore.admin.token";
  var loginSection = document.querySelector("[data-admin-login]");
  var panel = document.querySelector("[data-admin-panel]");
  var loginForm = document.querySelector("[data-login-form]");
  var tokenHint = document.querySelector("[data-token-hint]");
  var loginError = document.querySelector("[data-login-error]");
  var logoutBtn = document.querySelector("[data-logout]");
  var dataTools = document.querySelector("[data-admin-data-tools]");

  // Static Apps Script deployments do not expose the Node CSV/backup routes.
  if (TOKEN_MODE && dataTools) dataTools.hidden = true;

  var rowsEl = document.querySelector("[data-admin-rows]");
  var statsEl = document.querySelector("[data-admin-stats]");
  var pipelineEl = document.querySelector("[data-admin-pipeline]");
  var emptyEl = document.querySelector("[data-admin-empty]");
  var searchEl = document.querySelector("[data-admin-search]");
  var statusEl = document.querySelector("[data-admin-status]");
  var totalEl = document.querySelector("[data-stat-total]");
  var newCountEl = document.querySelector("[data-new-count]");
  var lastUpdatedEl = document.querySelector("[data-last-updated]");
  var shownEl = document.querySelector("[data-stat-shown]");

  var drawer = document.querySelector("[data-detail]");
  var drawerBody = document.querySelector("[data-detail-body]");

  var stages = [];
  var openApp = null;
  var knownRefs = null;      // references already shown to this admin
  var newRefs = [];          // arrived since the last manual refresh
  var pollTimer = null;

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
  }

  function fmtDate(v) {
    if (!v) return "—";
    var d = new Date(v);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }

  function fmtDateTime(v) {
    if (!v) return "";
    var d = new Date(v);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleString(undefined, {
      day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
    });
  }

  function stageLabel(key) {
    var found = stages.filter(function (s) { return s.key === key; })[0];
    return found ? found.label : key;
  }

  /* The session lives in an HttpOnly cookie, so requests just carry credentials.
     The X-Requested-With header is the CSRF check for state-changing calls. */
  function authHeaders(extra) {
    var h = { "X-Requested-With": CSRF["X-Requested-With"] };
    if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }

  /* Route names differ between the two backends: server.js answers
     /api/admin/applications and /api/admin/status, Code.gs answers
     path=admin and path=status (plus path=health). Keeping the table here
     means a panel action can never quietly hit a route that does not exist. */
  var TOKEN_ROUTES = {
    "admin/applications": "admin",
    "admin/enquiries": "admin",
    "admin/status": "status",
    "admin/health": "health"
  };

  /* Apps Script always answers HTTP 200, so a body-level error has to become
     a real rejection before the panel treats a call as saved. */
  function tokenFetch(url, options) {
    var opts = options || {};
    var token = "";
    try { token = sessionStorage.getItem(TOKEN_KEY) || ""; } catch (e) {}

    var qIndex = url.indexOf("?");
    var query = new URLSearchParams(qIndex > -1 ? url.slice(qIndex + 1) : "");
    var bare = (qIndex > -1 ? url.slice(0, qIndex) : url).replace(/^\/api\//, "");
    var route = TOKEN_ROUTES[bare];
    var method = (opts.method || "GET").toUpperCase();

    var done = function (res) {
      return res.text().then(function (raw) {
        var text = String(raw == null ? "" : raw).trim();
        var body = null;
        try { body = JSON.parse(text); } catch (e) { body = null; }
        if (!body || typeof body !== "object") {
          var shapeErr = new Error(res.status === 404
            ? "The Apps Script deployment was not found (404). Check the /exec URL in config.js."
            : "The Apps Script backend answered with a web page instead of data. Check that the deployment is shared with \"Anyone\" and that config.js points at its /exec URL.");
          shapeErr.status = res.status;
          throw shapeErr;
        }
        if (body.error) {
          var err = new Error(String(body.error));
          err.status = res.status;
          err.body = body;
          throw err;
        }
        return { ok: res.status >= 200 && res.status < 300, status: res.status, json: function () { return Promise.resolve(body); }, body: body };
      });
    };

    if (!route) {
      return Promise.reject(new Error("This action is not available with the Google Apps Script backend."));
    }

    if (method === "GET") {
      query.set("path", route);
      query.set("token", token);
      return fetch(API_BASE + "?" + query.toString(), {
        mode: "cors",
        redirect: "follow",
        headers: { Accept: "application/json" }
      }).then(done);
    }

    var payload = {};
    try { payload = JSON.parse(opts.body || "{}"); } catch (e) { payload = {}; }
    query.forEach(function (value, key) { payload[key] = value; });
    payload.path = route;
    payload.token = token;

    return fetch(API_BASE, {
      method: "POST",
      mode: "cors",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload)
    }).then(done);
  }

  function request(url, options) {
    var opts = options || {};
    opts.credentials = "same-origin";
    opts.headers = authHeaders(opts.headers || {});

    if (!TOKEN_MODE) return fetch(url, opts);

    /* Apps Script backend: the admin token is sent explicitly because there
       are no cookies. */
    return tokenFetch(url, opts);
  }

  /* ---------- Session ---------- */

  function showPanel() {
    loginSection.hidden = true;
    panel.hidden = false;
    logoutBtn.hidden = false;
    startPolling();
  }

  function signIn(withToken) {
    if (TOKEN_MODE) {
      try { sessionStorage.setItem(TOKEN_KEY, withToken); } catch (e) {}
      return request("/api/admin/applications")
        .then(function (res) {
          if (res.status === 401 || res.status === 403) {
            try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
            throw new Error("That token was rejected.");
          }
          return res.json();
        })
        .then(function (payload) {
          if (!payload || payload.error) throw new Error((payload && payload.error) || "Could not sign in.");
          applyPayload(payload);
          showPanel();
        });
    }

    return request("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: withToken })
    })
      .then(function (res) {
        return res.json().then(function (body) { return { ok: res.ok, status: res.status, body: body }; });
      })
      .then(function (r) {
        if (!r.ok) {
          if (r.status === 503) throw new Error("Admin is disabled. Set ADMIN_TOKEN on the server and restart.");
          throw new Error((r.body && r.body.error) || "That token was rejected.");
        }
        showPanel();
        loadHealth();
        return load();
      });
  }

  /* On load, reuse an existing cookie session so a refresh does not ask again. */
  function resumeSession() {
    return request("/api/admin/session")
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (info) {
        if (info && info.ok) {
          showPanel();
          return load().then(function () { return true; });
        }
        return false;
      })
      .catch(function () { return false; });
  }

  loginForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var field = loginForm.querySelector('[name="token"]');
    var value = (field.value || "").trim();
    loginError.hidden = true;
    if (!value) {
      loginError.hidden = false;
      loginError.textContent = "Enter the admin token.";
      field.focus();
      return;
    }
    var btn = loginForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = "Checking…";
    signIn(value)
      .then(function () {
        field.value = "";
      })
      .catch(function (err) {
        loginError.hidden = false;
        var message = err && err.message ? err.message : "Could not sign in.";
        if (/unauthoris|unauthoriz/i.test(message)) {
          message = "That token was rejected. Use the ADMIN_TOKEN saved in Apps Script \u2192 Project Settings \u2192 Script properties.";
        }
        loginError.textContent = message;
      })
      .then(function () {
        btn.disabled = false;
        btn.textContent = "Sign in";
      });
  });

  logoutBtn.addEventListener("click", function () {
    closeDrawer();
    if (TOKEN_MODE) {
      try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
      stopPolling();
      knownRefs = null;
      newRefs = [];
      panel.hidden = true;
      logoutBtn.hidden = true;
      loginSection.hidden = false;
      return;
    }
    request("/api/admin/logout", { method: "POST" })
      .catch(function () {})
      .then(function () {
        stopPolling();
        knownRefs = null;
        newRefs = [];
        panel.hidden = true;
        logoutBtn.hidden = true;
        loginSection.hidden = false;
      });
  });

  /* ---------- List ---------- */

  function applyPayload(payload) {
    if (!payload || !Array.isArray(payload.data) || !Array.isArray(payload.stages) || typeof payload.total !== "number") {
      throw new Error(TOKEN_MODE
        ? "The Apps Script backend did not return the application list. Check API_BASE and deploy the current Code.gs with the admin route."
        : "The admin API did not return the expected application list.");
    }

    stages = payload.stages;
    totalEl.textContent = payload.total || 0;
    shownEl.textContent = payload.shown || 0;
    if (lastUpdatedEl) {
      lastUpdatedEl.textContent = "updated " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    }

    // Highlight applications that arrived while this tab was open.
    var refs = (payload.data || []).map(function (a) { return a.reference; });
    if (knownRefs === null) {
      knownRefs = refs.slice();
    } else {
      refs.forEach(function (r) {
        if (knownRefs.indexOf(r) === -1 && newRefs.indexOf(r) === -1) newRefs.push(r);
      });
    }
    if (newRefs.length) {
      if (newCountEl) {
        newCountEl.hidden = false;
        newCountEl.textContent = newRefs.length;
      }
    }

    if (!statusEl.options.length || statusEl.options.length === 1) {
      statusEl.innerHTML = '<option value="">All statuses</option>' +
        stages.map(function (s) {
          return '<option value="' + esc(s.key) + '">' + esc(s.label) + "</option>";
        }).join("");
    }

    renderStats(payload.counts || {});
    renderPipeline(payload);
    renderRows(payload.data || []);
  }

  function renderStats(counts) {
    statsEl.innerHTML = stages.filter(function (s) {
      return ["received", "screening", "review", "interview", "approved", "rejected"].indexOf(s.key) !== -1;
    }).map(function (s) {
      var on = statusEl.value === s.key ? " is-on" : "";
      return '<button type="button" class="admin-stat' + on + '" data-quick="' + esc(s.key) + '">' +
        '<span class="admin-stat__num">' + (counts[s.key] || 0) + "</span>" +
        '<span class="admin-stat__label">' + esc(s.label) + "</span></button>";
    }).join("");
  }

  /* The pipeline is the quickest read of where the whole portfolio of
     applications sits: how many are at each stage right now. Click a stage
     to filter the table to it. */
  function renderPipeline(payload) {
    var counts = payload.counts || {};
    var stages = payload.stages || [];
    var total = payload.total || 0;
    pipelineEl.innerHTML =
      '<div class="admin-pipeline__head">' +
        '<p class="admin-pipeline__title">Where the applications are</p>' +
        '<p class="admin-pipeline__hint">Click a stage to filter the table to it.</p>' +
      "</div>" +
      '<div class="admin-pipeline__bars">' +
        stages.map(function (s) {
          var n = counts[s.key] || 0;
          var pct = total ? Math.round((n / total) * 100) : 0;
          var on = statusEl.value === s.key ? " is-on" : "";
          return '<button type="button" class="admin-pipeline__stage' + on + '" data-quick="' + esc(s.key) + '">' +
            '<span class="admin-pipeline__label">' + esc(s.label) + "</span>" +
            '<span class="admin-pipeline__bar"><span style="width:' + pct + '%"></span></span>' +
            '<span class="admin-pipeline__count">' + n + "</span>" +
          "</button>";
        }).join("") +
      "</div>";
  }

  function renderRows(list) {
    if (!list.length) {
      rowsEl.innerHTML = "";
      emptyEl.hidden = false;
      var hasFilter = Boolean((searchEl.value || "").trim() || statusEl.value);
      var total = Number(totalEl.textContent) || 0;
      emptyEl.textContent = hasFilter && total > 0
        ? "No applications match this filter."
        : "No applications found. If you expected submissions, confirm this Admin uses the same Apps Script deployment and Sheet as the Apply form.";
      return;
    }
    emptyEl.hidden = true;
    emptyEl.textContent = "No applications match this filter.";
    rowsEl.innerHTML = list.map(function (a) {
      var isNew = newRefs.indexOf(a.reference) !== -1 ? " is-new" : "";
      return '<tr class="' + (isNew ? "is-new" : "") + '" data-ref="' + esc(a.reference) + '">' +
        '<td><span class="mono">' + esc(a.reference) + "</span></td>" +
        '<td><strong>' + esc(a.name) + "</strong>" +
          (a.organisation ? '<br><span class="admin-dim">' + esc(a.organisation) + "</span>" : "") + "</td>" +
        '<td><a href="mailto:' + esc(a.email) + '">' + esc(a.email) + "</a>" +
          (a.phone ? '<br><a href="tel:' + esc(a.phone) + '">' + esc(a.phone) + "</a>" : "") + "</td>" +
        "<td>" + esc(a.track_label || a.track) + "<br>" +
          '<span class="admin-dim">' + esc(a.project) + "</span></td>" +
        '<td><span class="track-badge track-badge--' + esc(a.status) + '">' + esc(stageLabel(a.status)) + "</span></td>" +
        '<td class="admin-dim">' + esc(fmtDate(a.submitted_at)) + "</td>" +
        '<td><button class="btn btn--ghost btn--sm" type="button" data-open="' + esc(a.reference) + '">Open</button></td>' +
        "</tr>";
    }).join("");
  }

  function load() {
    var params = new URLSearchParams();
    var q = (searchEl.value || "").trim();
    if (q) params.set("q", q);
    if (statusEl.value) params.set("status", statusEl.value);
    var url = "/api/admin/applications" + (params.toString() ? "?" + params.toString() : "");

    return request(url)
      .then(function (res) {
        if (res.status === 401) throw new Error("Session expired.");
        return res.json();
      })
      .then(applyPayload)
      .catch(function (err) {
        panel.hidden = true;
        loginSection.hidden = false;
        loginError.hidden = false;
        loginError.textContent = err.message;
      });
  }

  var searchTimer;
  searchEl.addEventListener("input", function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(load, 280);
  });
  statusEl.addEventListener("change", load);
  function markAllSeen() {
    newRefs.forEach(function (r) {
      if (knownRefs && knownRefs.indexOf(r) === -1) knownRefs.push(r);
    });
    newRefs = [];
    if (newCountEl) {
      newCountEl.hidden = true;
      newCountEl.textContent = "0";
    }
  }

  document.querySelector("[data-refresh]").addEventListener("click", function () {
    markAllSeen();
    load();
  });

  /* Poll just the count endpoint so a new application shows up without a
     refresh. Only the total is fetched, so this stays cheap. */
  function startPolling() {
    stopPolling();
    // Apps Script has no cheap count route, and every poll there rewrites the
    // sheet's quota — so the panel refreshes on demand instead.
    if (TOKEN_MODE) return;
    pollTimer = setInterval(function () {
      // Do not yank the table while a status change is in flight.
      if (document.body.style.overflow === "hidden") return;
      request("/api/admin/count")
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (info) {
          if (!info) return;
          if (lastUpdatedEl && info.total !== Number(totalEl.textContent)) load();
        })
        .catch(function () {});
    }, 30000);
  }

  function stopPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = null;
  }

  function quickFilter(e) {
    var btn = e.target.closest("[data-quick]");
    if (!btn) return;
    var next = btn.getAttribute("data-quick");
    statusEl.value = statusEl.value === next ? "" : next;
    load();
  }
  statsEl.addEventListener("click", quickFilter);
  pipelineEl.addEventListener("click", quickFilter);

  /* ---------- Detail + status changes ---------- */

  rowsEl.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-open]");
    if (!btn) return;
    openDetail(btn.getAttribute("data-open"));
  });

  function openDetail(reference) {
    return request("/api/admin/applications")
      .then(function (r) { return r.json(); })
      .then(function (payload) {
        var app = (payload.data || []).filter(function (a) { return a.reference === reference; })[0];
        if (!app) return;
        openApp = app;
        renderDetail(app);
        drawer.hidden = false;
        drawer.setAttribute("aria-hidden", "false");
        document.body.style.overflow = "hidden";
      });
  }

  function field(label, value, full) {
    if (!value) return "";
    return '<div class="detail-field' + (full ? " detail-field--full" : "") + '">' +
      "<dt>" + esc(label) + "</dt><dd>" + esc(value) + "</dd></div>";
  }

  function renderDetail(a) {
    var history = (a.history || []).slice().reverse();
    drawerBody.innerHTML =
      '<p class="mono" style="color:var(--accent)">' + esc(a.reference) + "</p>" +
      '<h2 class="h3" id="detail-title" style="margin:.4rem 0 .2rem">' + esc(a.name) + "</h2>" +
      '<p class="detail-client"><a href="/track?ref=' + encodeURIComponent(a.reference) +
        "&contact=" + encodeURIComponent(a.email || "") + '" target="_blank" rel="noopener">' +
        "Preview the applicant's tracking page \u2197</a></p>" +
      '<p class="body-sm" style="margin-bottom:1.4rem">' + esc(a.project) + " &middot; " + esc(a.track_label || a.track) + "</p>" +

      '<div class="detail-block">' +
        "<h3>Contact</h3>" +
        '<dl class="detail-fields">' +
          field("Email", a.email) +
          field("Phone", a.phone) +
          field("Country", a.country) +
          field("Organisation", a.organisation) +
          field("Role", a.role) +
          field("Website", a.website) +
        "</dl>" +
      "</div>" +

      '<div class="detail-block">' +
        "<h3>The work</h3>" +
        '<dl class="detail-fields">' +
          field("Summary", a.summary, true) +
          field("Problem", a.problem, true) +
          field("Solution", a.solution, true) +
          field("Request", a.amount) +
          field("Stage", a.stage) +
          field("People served", a.reach) +
          field("Evidence", a.evidence, true) +
          field("Use of funds", a.use_of_funds, true) +
        "</dl>" +
      "</div>" +

      '<div class="detail-block">' +
        "<h3>Set status</h3>" +
        '<p class="body-sm" style="margin-bottom:.8rem">The applicant sees this change immediately at <code>/track</code>.</p>' +
        '<div class="stage-grid">' +
          stages.map(function (s) {
            var active = s.key === a.status ? " is-active" : "";
            return '<button type="button" class="stage-btn' + active + " stage-btn--" + esc(s.key) + '" data-set-status="' + esc(s.key) + '">' +
              esc(s.label) + "</button>";
          }).join("") +
        "</div>" +
        '<div class="field" style="margin-top:1rem">' +
          '<label for="d-note">Note shown to the applicant (optional)</label>' +
          '<textarea id="d-note" data-status-note rows="3">' + esc(a.decision_note || "") + "</textarea>" +
          '<span class="field__hint">This is exactly what the applicant reads at /track. Clear it to remove the note.</span>' +
        "</div>" +
        '<p class="detail-status" data-detail-status role="status"></p>' +
      "</div>" +

      '<div class="detail-block">' +
        "<h3>Stage history</h3>" +
        (history.length
          ? '<ul class="track-history__list">' + history.map(function (h) {
              return "<li><span>" + esc(stageLabel(h.status)) + "</span>" +
                (h.note ? '<span class="track-history__note">' + esc(h.note) + "</span>" : "") +
                "<time>" + esc(fmtDateTime(h.at)) + "</time></li>";
            }).join("") + "</ul>"
          : '<p class="body-sm">No changes recorded yet.</p>') +
      "</div>" +

      '<div class="detail-block admin-dim">' +
        '<p class="body-sm">Submitted ' + esc(fmtDateTime(a.submitted_at)) +
        (a.time_on_form_seconds ? " &middot; " + esc(Math.round(a.time_on_form_seconds / 60)) + " min on form" : "") +
        (a.ip_hash ? " &middot; ip " + esc(a.ip_hash) : "") + "</p>" +
      "</div>";
  }

  drawerBody.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-set-status]");
    if (!btn || !openApp) return;
    var next = btn.getAttribute("data-set-status");
    var noteEl = drawerBody.querySelector("[data-status-note]");
    var statusEl2 = drawerBody.querySelector("[data-detail-status]");
    var note = noteEl ? (noteEl.value || "").trim() : "";

    Array.prototype.forEach.call(drawerBody.querySelectorAll(".stage-btn"), function (b) {
      b.disabled = true;
    });
    if (statusEl2) statusEl2.textContent = "Saving…";

    request("/api/admin/status?ref=" + encodeURIComponent(openApp.reference), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: next, note: note })
    })
      .then(function (res) {
        return res.json().then(function (body) { return { ok: res.ok, body: body }; });
      })
      .then(function (r) {
        if (!r.ok) throw new Error((r.body && r.body.error) || "Could not save.");
        var reference = openApp.reference;
        return load()
          .then(function () { return openDetail(reference); })
          .then(function () {
            var fresh = drawerBody.querySelector("[data-detail-status]");
            if (fresh) {
              fresh.textContent = "Saved — the applicant now sees \u201c" + stageLabel(next) + "\u201d on /track.";
              fresh.className = "detail-status is-ok";
            }
          });
      })
      .catch(function (err) {
        if (statusEl2) {
          statusEl2.textContent = err.message;
          statusEl2.className = "detail-status is-error";
        }
      })
      .then(function () {
        Array.prototype.forEach.call(drawerBody.querySelectorAll(".stage-btn"), function (b) {
          b.disabled = false;
        });
      });
  });

  function closeDrawer() {
    drawer.hidden = true;
    drawer.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    openApp = null;
  }

  document.querySelector("[data-detail-close]").addEventListener("click", closeDrawer);
  drawer.addEventListener("click", function (e) {
    if (e.target === drawer) closeDrawer();
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !drawer.hidden) closeDrawer();
  });

  /* ---------- Storage health ---------- */
  var storageEl = document.querySelector("[data-admin-storage]");

  function loadHealth() {
    if (!storageEl) return;
    request("/api/admin/health")
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (info) {
        if (!info) return;
        var apps = info.files && info.files["applications.json"];
        storageEl.hidden = false;
        storageEl.innerHTML = info.writable
          ? "Stored on this server at <code>" + esc(info.data_dir) + "</code> — " +
            (apps ? apps.records : 0) + " applications, " + ((apps && apps.bytes) || 0) + " bytes. " +
            "No external database. Download a <strong>Backup</strong> regularly."
          : "\u26a0 The data directory is not writable: " + esc(info.error || "unknown error") +
            ". Applications submitted right now may not be saved.";
        storageEl.className = "admin-storage" + (info.writable ? "" : " is-bad");
      })
      .catch(function () {});
  }

  /* ---------- Boot ---------- */
  if (tokenHint && TOKEN_MODE) {
    tokenHint.textContent = "Google Apps Script backend: the token is checked on every request and kept only in this tab.";
  }
  if (TOKEN_MODE) {
    // Nothing is stored between visits beyond the tab's sessionStorage.
    var saved = "";
    try { saved = sessionStorage.getItem(TOKEN_KEY) || ""; } catch (e) {}
    if (saved) {
      var field = loginForm.querySelector('[name="token"]');
      if (field) field.value = saved;
      signIn(saved).catch(function () {
        try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) {}
      });
    }
  } else {
    resumeSession().then(function (ok) { if (ok) loadHealth(); });
  }
})();
