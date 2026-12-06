/* Avenore Fund — public application tracker */
(function () {
  "use strict";

  var form = document.querySelector("[data-track-form]");
  if (!form) return;

  /* Same as the apply form: relative /api on a real server, or a Google Apps
     Script URL from config.js. */
  function apiGet(path, params) {
    var cfg = window.AVENORE_CONFIG || {};
    var base = (cfg.API_BASE || "").replace(/\/+$/, "");
    var query = new URLSearchParams(params || {}).toString();
    if (!base) return fetch(path + (query ? "?" + query : ""), { headers: { Accept: "application/json" } });

    var p = Object.assign({ path: path.replace(/^\/api\//, "") }, params || {});
    var url = base + "?" + new URLSearchParams(p).toString();
    return fetch(url, { mode: "cors", redirect: "follow", headers: { Accept: "application/json" } });
  }

  var resultBox = document.querySelector("[data-track-result]");
  var errorBanner = document.querySelector("[data-track-error]");
  var submit = form.querySelector("[data-track-submit]");
  var submitLabel = submit ? submit.innerHTML : "";

  var el = {
    ref: document.querySelector("[data-track-ref]"),
    project: document.querySelector("[data-track-project]"),
    submitted: document.querySelector("[data-track-submitted]"),
    badge: document.querySelector("[data-track-badge]"),
    note: document.querySelector("[data-track-note]"),
    steps: document.querySelector("[data-track-steps]"),
    historyWrap: document.querySelector("[data-track-history-wrap]"),
    history: document.querySelector("[data-track-history]")
  };

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
  }

  function setError(name, message) {
    var slot = form.querySelector('[data-error-for="' + name + '"]');
    var field = form.querySelector('[name="' + name + '"]');
    if (slot) slot.textContent = message || "";
    if (field) {
      if (message) field.setAttribute("aria-invalid", "true");
      else field.removeAttribute("aria-invalid");
    }
  }

  function showError(message) {
    errorBanner.hidden = false;
    errorBanner.textContent = message;
  }

  function formatDate(value) {
    if (!value) return "—";
    var d = new Date(value);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });
  }

  function formatDateTime(value) {
    if (!value) return "";
    var d = new Date(value);
    if (isNaN(d.getTime())) return "";
    return d.toLocaleString(undefined, {
      day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit"
    });
  }

  var terminal = { approved: true, rejected: true };

  function render(app) {
    el.ref.textContent = app.reference || "—";
    el.project.textContent = app.project || "Application";
    el.submitted.textContent = formatDate(app.submitted_at);

    var stages = app.stages || [];
    var activeIndex = typeof app.stage_index === "number" ? app.stage_index : 0;
    var key = app.status || "received";

    el.badge.textContent = (stages[activeIndex] && stages[activeIndex].label) || key;
    el.badge.className = "track-badge track-badge--" + key;

    if (app.decision_note) {
      el.note.hidden = false;
      el.note.textContent = app.decision_note;
      el.note.className = "track-note track-note--" + key;
    } else {
      el.note.hidden = true;
    }

    // The two terminal outcomes replace the linear ladder once reached.
    var isTerminal = terminal[key];

    el.steps.innerHTML = stages.map(function (stage, i) {
      var state;
      if (isTerminal) {
        // approved/rejected are the last stage; everything before counts as done
        if (stage.key === key) state = "is-current is-" + stage.key;
        else state = i < activeIndex ? "is-done" : "";
      } else {
        if (i < activeIndex) state = "is-done";
        else if (i === activeIndex) state = "is-current";
        else state = "";
      }
      var meta = "";
      if (state === "is-current") meta = '<span class="track-step__now">Current stage</span>';
      return (
        '<li class="track-step ' + state + '">' +
          '<span class="track-step__dot" aria-hidden="true"></span>' +
          '<div class="track-step__body">' +
            '<p class="track-step__label">' + esc(stage.label) + '</p>' +
            '<p class="track-step__desc">' + esc(stage.desc) + "</p>" +
            meta +
          "</div>" +
        "</li>"
      );
    }).join("");

    var history = app.history || [];
    if (history.length) {
      el.historyWrap.hidden = false;
      el.history.innerHTML = history.slice().reverse().map(function (h) {
        var label = h.status;
        var match = stages.filter(function (s) { return s.key === h.status; })[0];
        if (match) label = match.label;
        return (
          "<li>" +
            "<span>" + esc(label) + "</span>" +
            (h.note ? '<span class="track-history__note">' + esc(h.note) + "</span>" : "") +
            '<time datetime="' + esc(h.at) + '">' + esc(formatDateTime(h.at)) + "</time>" +
          "</li>"
        );
      }).join("");
    } else {
      el.historyWrap.hidden = true;
    }

    resultBox.hidden = false;
    resultBox.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function lookup(ref, contact) {
    submit.disabled = true;
    submit.textContent = "Checking…";
    errorBanner.hidden = true;

    apiGet("/api/track", { ref: ref, contact: contact })
      .then(function (res) {
        return res.json().then(function (body) { return { ok: res.ok, status: res.status, body: body }; });
      })
      .then(function (r) {
        if (!r.ok) {
          if (r.status === 404) throw new Error("No application matched that reference and contact details. Check the reference and try the other contact method.");
          throw new Error((r.body && r.body.error) || "Could not look that up.");
        }
        render(r.body.application);
      })
      .catch(function (err) {
        resultBox.hidden = true;
        showError(err.message);
      })
      .then(function () {
        submit.disabled = false;
        submit.innerHTML = submitLabel;
      });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var refField = form.querySelector('[name="ref"]');
    var contactField = form.querySelector('[name="contact"]');
    var ref = (refField.value || "").trim().toUpperCase();
    var contact = (contactField.value || "").trim();

    setError("ref", "");
    setError("contact", "");

    var bad = false;
    if (ref.length < 4) { setError("ref", "Enter the reference from your confirmation."); bad = true; }
    if (contact.length < 5) { setError("contact", "Enter the email or phone number you applied with."); bad = true; }
    if (bad) return;

    lookup(ref, contact);
  });

  /* Deep link support: /track?ref=AVN-2026-0001&contact=you@example.com */
  var params = new URLSearchParams(window.location.search);
  var preRef = params.get("ref");
  var preContact = params.get("contact");
  if (preRef) form.querySelector('[name="ref"]').value = preRef.toUpperCase();
  if (preContact) form.querySelector('[name="contact"]').value = preContact;
  if (preRef && preContact) {
    lookup(preRef.trim().toUpperCase(), preContact.trim());
  }
})();
