/* Avenore Fund — application admin panel */
(function () {
  "use strict";

  var TOKEN_KEY = "avenore.admin.token";
  var loginSection = document.querySelector("[data-admin-login]");
  var panel = document.querySelector("[data-admin-panel]");
  var loginForm = document.querySelector("[data-login-form]");
  var loginError = document.querySelector("[data-login-error]");
  var logoutBtn = document.querySelector("[data-logout]");

  var rowsEl = document.querySelector("[data-admin-rows]");
  var statsEl = document.querySelector("[data-admin-stats]");
  var emptyEl = document.querySelector("[data-admin-empty]");
  var searchEl = document.querySelector("[data-admin-search]");
  var statusEl = document.querySelector("[data-admin-status]");
  var totalEl = document.querySelector("[data-stat-total]");
  var shownEl = document.querySelector("[data-stat-shown]");

  var drawer = document.querySelector("[data-detail]");
  var drawerBody = document.querySelector("[data-detail-body]");

  var token = "";
  var stages = [];
  var openApp = null;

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

  function authHeaders(extra) {
    var h = { Authorization: "Bearer " + token };
    if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }

  /* ---------- Session ---------- */

  function signIn(withToken) {
    token = withToken;
    return fetch("/api/admin/applications", { headers: authHeaders() })
      .then(function (res) {
        if (res.status === 401) throw new Error("That token was rejected.");
        if (res.status === 503) throw new Error("Admin API is disabled. Set ADMIN_TOKEN on the server and restart.");
        if (!res.ok) throw new Error("Could not reach the admin API.");
        return res.json();
      })
      .then(function (payload) {
        try { localStorage.setItem(TOKEN_KEY, token); } catch (e) {}
        loginSection.hidden = true;
        panel.hidden = false;
        logoutBtn.hidden = false;
        applyPayload(payload);
      });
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
    signIn(value).catch(function (err) {
      loginError.hidden = false;
      loginError.textContent = err.message;
    });
  });

  logoutBtn.addEventListener("click", function () {
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}
    token = "";
    panel.hidden = true;
    logoutBtn.hidden = true;
    loginSection.hidden = false;
    closeDrawer();
  });

  /* ---------- List ---------- */

  function applyPayload(payload) {
    stages = payload.stages || [];
    totalEl.textContent = payload.total || 0;
    shownEl.textContent = payload.shown || 0;

    if (!statusEl.options.length || statusEl.options.length === 1) {
      statusEl.innerHTML = '<option value="">All statuses</option>' +
        stages.map(function (s) {
          return '<option value="' + esc(s.key) + '">' + esc(s.label) + "</option>";
        }).join("");
    }

    renderStats(payload.counts || {});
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

  function renderRows(list) {
    if (!list.length) {
      rowsEl.innerHTML = "";
      emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;
    rowsEl.innerHTML = list.map(function (a) {
      return '<tr data-ref="' + esc(a.reference) + '">' +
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

    return fetch(url, { headers: authHeaders() })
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
  document.querySelector("[data-refresh]").addEventListener("click", load);

  statsEl.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-quick]");
    if (!btn) return;
    var next = btn.getAttribute("data-quick");
    statusEl.value = statusEl.value === next ? "" : next;
    load();
  });

  /* ---------- Detail + status changes ---------- */

  rowsEl.addEventListener("click", function (e) {
    var btn = e.target.closest("[data-open]");
    if (!btn) return;
    openDetail(btn.getAttribute("data-open"));
  });

  function openDetail(reference) {
    return fetch("/api/admin/applications", { headers: authHeaders() })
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
          '<textarea id="d-note" data-status-note rows="3" placeholder="e.g. Shortlisted — we will call this week. Or, for a rejection, one clear sentence on why.">' + esc(a.decision_note || "") + "</textarea>" +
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

    fetch("/api/admin/status?ref=" + encodeURIComponent(openApp.reference), {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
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

  /* ---------- Boot: resume a stored session ---------- */
  try {
    var stored = localStorage.getItem(TOKEN_KEY);
    if (stored) {
      signIn(stored).catch(function () {
        try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}
      });
    }
  } catch (e) {}
})();
