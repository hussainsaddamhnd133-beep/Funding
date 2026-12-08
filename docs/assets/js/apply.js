/* Avenore Fund — multi-step application */
(function () {
  "use strict";

  var root = document.querySelector("[data-apply-root]");
  if (!root) return;

  /* One shared HTTP layer (assets/js/api.js) knows both backends and maps
     /api/applications to the route the Apps Script backend expects. */
  function apiPost(path, payload) {
    return window.AvenoreApi.post(path, payload);
  }

  /* Last-resort escape hatch: the applicant keeps their answers even if every
     network call fails. */
  function draftAsText(payload) {
    var labels = {
      name: "Name", email: "Email", phone: "Phone", country: "Country",
      role: "Role", organisation: "Organisation", website: "Website",
      project: "Project", summary: "One-liner", problem: "Problem",
      solution: "Solution", amount: "Request", stage: "Stage",
      reach: "People served", evidence: "Evidence", use_of_funds: "Use of funds"
    };
    return Object.keys(labels).map(function (key) {
      var value = payload[key];
      return value ? labels[key] + ": " + value : "";
    }).filter(Boolean).join("\n\n");
  }

  var form = root.querySelector("[data-apply-form]");
  var steps = Array.prototype.slice.call(root.querySelectorAll(".form-step"));
  var progress = Array.prototype.slice.call(root.querySelectorAll("[data-progress]"));
  var announce = root.querySelector("[data-step-announce]");
  var errorBanner = root.querySelector("[data-form-error]");
  var successPanel = root.querySelector("[data-success]");
  var submitBtn = root.querySelector("[data-submit]");
  var reviewList = root.querySelector("[data-review]");
  var draftKey = "avenore.application.draft.v1";
  var current = 1;
  var startedAt = Date.now();

  var trackLabels = {
    discovery: "Discovery grant",
    proof: "Proof grant",
    scale: "Scale facility",
    fellowship: "Avenore Fellowship"
  };
  var stepTitles = { 1: "about you", 2: "the work", 3: "review" };

  /* ---------- Prefill track from ?track= ---------- */
  var params = new URLSearchParams(window.location.search);
  var requested = (params.get("track") || "").toLowerCase();
  if (trackLabels[requested]) {
    var radio = form.querySelector('input[name="track"][value="' + requested + '"]');
    if (radio) {
      radio.checked = true;
      toggleAmountField();
    }
  }

  function toggleAmountField() {
    var selected = form.querySelector('input[name="track"]:checked');
    var isFellowship = selected && selected.value === "fellowship";
    var wrap = root.querySelector("[data-amount-field]");
    var select = root.querySelector("#f-amount");
    if (!wrap || !select) return;
    wrap.style.display = isFellowship ? "none" : "";
    if (isFellowship) {
      select.value = "Fellowship stipend";
      select.required = false;
    } else {
      if (select.value === "Fellowship stipend") select.value = "";
      select.required = true;
    }
  }

  form.querySelectorAll('input[name="track"]').forEach(function (input) {
    input.addEventListener("change", toggleAmountField);
  });

  /* ---------- Fields ---------- */
  function fieldByName(name) {
    return form.querySelector('[name="' + name + '"]');
  }

  function valueOf(name) {
    var el = fieldByName(name);
    if (!el) return "";
    if (el.type === "checkbox") return el.checked ? "Yes" : "No";
    return (el.value || "").trim();
  }

  function setError(name, message) {
    var slot = root.querySelector('[data-error-for="' + name + '"]');
    var el = fieldByName(name);
    if (slot) slot.textContent = message || "";
    if (el) {
      if (message) el.setAttribute("aria-invalid", "true");
      else el.removeAttribute("aria-invalid");
    }
  }

  function validateStep(step) {
    var errors = [];
    var rules = step === 1
      ? {
          track: [function (v) { return !!v; }, "Choose a funding track."],
          name: [function (v) { return v.length >= 2; }, "Please enter your full name."],
          email: [function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v); }, "Enter a valid email address."],
          phone: [function (v) { return /^[+]?[0-9][0-9\s().-]{6,}$/.test(v); }, "A phone number is required so we can reach you."],
          country: [function (v) { return v.length >= 2; }, "Tell us where you operate."],
          role: [function (v) { return v.length >= 2; }, "Tell us your role in the work."]
        }
      : {
          project: [function (v) { return v.length >= 2; }, "Give the project a name."],
          summary: [function (v) { return v.length >= 15; }, "Use at least 15 characters for the one-line summary."],
          problem: [function (v) { return v.length >= 40; }, "Please describe the problem in at least a sentence or two."],
          solution: [function (v) { return v.length >= 40; }, "Please describe how the solution works."],
          stage: [function (v) { return !!v; }, "Select the current stage."],
          reach: [function (v) { return v !== "" && Number(v) >= 0; }, "Enter the number of people served so far (0 is fine)."],
          evidence: [function (v) { return v.length >= 3; }, "Tell us what evidence exists today."],
          use_of_funds: [function (v) { return v.length >= 30; }, "Describe what the funding would pay for."]
        };

    // clear previous
    Object.keys(rules).forEach(function (key) { setError(key, ""); });

    var selectedTrack = form.querySelector('input[name="track"]:checked');
    var isFellowship = !!selectedTrack && selectedTrack.value === "fellowship";

    Object.keys(rules).forEach(function (key) {
      var value = key === "track" ? ((form.querySelector('input[name="track"]:checked') || {}).value || "") : valueOf(key);
      var test = rules[key][0];
      var message = rules[key][1];
      if (!test(value)) {
        setError(key, message);
        errors.push(key);
      }
    });

    if (step === 2 && !isFellowship && !valueOf("amount")) {
      setError("amount", "Select an approximate funding range.");
      errors.push("amount");
    }

    if (errors.length) {
      var first = fieldByName(errors[0]);
      if (first && first.focus) first.focus();
      else {
        var radioFirst = form.querySelector('input[name="track"]');
        if (radioFirst) radioFirst.focus();
      }
      return false;
    }
    return true;
  }

  /* ---------- Navigation ---------- */
  function showStep(n, skipFocus) {
    current = n;
    steps.forEach(function (step) {
      step.classList.toggle("is-active", Number(step.getAttribute("data-step")) === n);
    });
    progress.forEach(function (item) {
      var i = Number(item.getAttribute("data-progress"));
      item.classList.toggle("is-active", i === n);
      item.classList.toggle("is-done", i < n);
    });
    if (announce) announce.textContent = "Step " + n + " of 3: " + stepTitles[n];
    errorBanner.hidden = true;
    if (n === 3) buildReview();
    if (!skipFocus) {
      var focusTarget = root.querySelector('.form-step[data-step="' + n + '"] h2');
      if (focusTarget) {
        focusTarget.setAttribute("tabindex", "-1");
        focusTarget.focus({ preventScroll: true });
      }
      root.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    saveDraft();
  }

  root.querySelectorAll("[data-next]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (validateStep(current)) showStep(Number(btn.getAttribute("data-next")));
    });
  });
  root.querySelectorAll("[data-back]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      showStep(Number(btn.getAttribute("data-back")));
    });
  });

  /* ---------- Review ---------- */
  function buildReview() {
    if (!reviewList) return;
    var rows = [
      ["Track", trackLabels[(form.querySelector('input[name="track"]:checked') || {}).value] || "—"],
      ["Applicant", valueOf("name")],
      ["Email", valueOf("email")],
      ["Phone", valueOf("phone")],
      ["Country", valueOf("country")],
      ["Organisation", valueOf("organisation") || "—"],
      ["Role", valueOf("role")],
      ["Website", valueOf("website") || "—"],
      ["Project", valueOf("project")],
      ["One-liner", valueOf("summary")],
      ["Problem", valueOf("problem")],
      ["Solution", valueOf("solution")],
      ["Request", valueOf("amount") || "Fellowship stipend"],
      ["Stage", valueOf("stage")],
      ["People served", valueOf("reach")],
      ["Evidence today", valueOf("evidence")],
      ["Use of funds", valueOf("use_of_funds")]
    ];
    reviewList.innerHTML = rows.map(function (row) {
      return '<div class="review-row"><dt>' + escapeHtml(row[0]) + '</dt><dd>' + (escapeHtml(row[1]) || "—") + "</dd></div>";
    }).join("");
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
  }

  /* ---------- Counter ---------- */
  var summary = fieldByName("summary");
  var counter = root.querySelector("[data-summary-count]");
  if (summary && counter) {
    var updateCount = function () { counter.textContent = summary.value.length + " / 160 characters"; };
    summary.addEventListener("input", updateCount);
    updateCount();
  }

  /* ---------- Draft ---------- */
  function collect() {
    var data = {};
    form.querySelectorAll("input, select, textarea").forEach(function (el) {
      if (!el.name) return;
      if (el.type === "checkbox") data[el.name] = el.checked;
      else if (el.type === "radio") { if (el.checked) data[el.name] = el.value; }
      else data[el.name] = el.value;
    });
    return data;
  }

  var saveTimer;
  function saveDraft() {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(function () {
      try { localStorage.setItem(draftKey, JSON.stringify(collect())); } catch (e) { /* storage unavailable */ }
    }, 400);
  }

  function restoreDraft() {
    var raw;
    try { raw = localStorage.getItem(draftKey); } catch (e) { return; }
    if (!raw) return;
    var data;
    try { data = JSON.parse(raw); } catch (e) { return; }
    Object.keys(data).forEach(function (name) {
      if (name.indexOf("consent_") === 0) return; // consent is never restored silently
      var el = fieldByName(name);
      if (!el) return;
      if (el.type === "checkbox") el.checked = !!data[name];
      else if (el.type === "radio") {
        var match = form.querySelector('input[name="' + name + '"][value="' + data[name] + '"]');
        if (match) match.checked = true;
      } else el.value = data[name];
    });
    toggleAmountField();
    if (data.name || data.project) {
      errorBanner.hidden = false;
      errorBanner.style.background = "var(--gold-soft)";
      errorBanner.style.borderColor = "transparent";
      errorBanner.style.color = "#6d5215";
      errorBanner.textContent = "We restored a draft saved in this browser. Change anything you like, or start fresh by submitting.";
    }
  }

  form.addEventListener("input", saveDraft);
  form.addEventListener("change", saveDraft);

  /* ---------- Submit ---------- */
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!validateStep(1)) { showStep(1, true); validateStep(1); return; }
    if (!validateStep(2)) { showStep(2, true); validateStep(2); return; }

    var consentAccuracy = fieldByName("consent_accuracy");
    var consentPrivacy = fieldByName("consent_privacy");
    setError("consent_accuracy", consentAccuracy && consentAccuracy.checked ? "" : "Please confirm the information is accurate.");
    setError("consent_privacy", consentPrivacy && consentPrivacy.checked ? "" : "Please accept the privacy notice.");
    if (!consentAccuracy.checked || !consentPrivacy.checked) return;

    var payload = collect();
    payload.track_label = trackLabels[payload.track] || payload.track;
    payload.submitted_at = new Date().toISOString();
    payload.time_on_form_seconds = Math.round((Date.now() - startedAt) / 1000);
    payload.source = "web";

    submitBtn.disabled = true;
    var original = submitBtn.innerHTML;
    submitBtn.textContent = "Submitting…";

    apiPost("/api/applications", payload)
      .then(function (result) {
        try { localStorage.removeItem(draftKey); } catch (err) { /* ignore */ }
        form.hidden = true;
        errorBanner.hidden = true;
        var progressBar = root.querySelector(".form-progress");
        if (progressBar) progressBar.hidden = true;
        successPanel.hidden = false;
        var ref = root.querySelector("[data-reference]");
        if (ref) ref.textContent = (result && result.reference) || "REF-0000-0000";
        root.scrollIntoView({ behavior: "smooth", block: "start" });
        successPanel.setAttribute("tabindex", "-1");
        successPanel.focus({ preventScroll: true });
      })
      .catch(function (err) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = original;
        errorBanner.hidden = false;
        errorBanner.textContent = "";

        var line = document.createElement("p");
        line.style.margin = "0 0 .6rem";
        line.textContent = "We could not submit the form. " + err.message;
        errorBanner.appendChild(line);



        var saved = document.createElement("p");
        saved.style.margin = "0 0 .6rem";
        saved.textContent = "Your answers are still here and saved as a draft in this browser, so nothing is lost. Try again in a moment, or send the same details by email:";
        errorBanner.appendChild(saved);

        var link = document.createElement("a");
        link.href = window.AvenoreApi.mailto(
          "programs@avenore.fund",
          "Funding application \u2014 " + (payload.project || payload.name || "Avenore"),
          draftAsText(payload)
        );
        link.textContent = "Email this application to programs@avenore.fund";
        link.style.textDecoration = "underline";
        errorBanner.appendChild(link);

        /* "Unknown path" almost always means the deployed Code.gs is older than
           this page. Ask the deployment and put the answer right under the
           error, where it cannot be missed. */
        if (/unknown path/i.test(err && err.message ? err.message : "")) {
          window.AvenoreApi.diagnose().then(function (hint) {
            if (!hint || !errorBanner.contains(saved)) return;
            var why = document.createElement("p");
            why.style.margin = ".6rem 0 0";
            why.style.fontWeight = "600";
            why.textContent = hint;
            errorBanner.insertBefore(why, saved);
          });
        }

        errorBanner.scrollIntoView({ behavior: "smooth", block: "center" });
      });
  });

  /* ---------- Init ---------- */
  restoreDraft();
  toggleAmountField();
})();
