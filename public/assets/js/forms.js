/* Avenore Fund — partner / funder enquiry form */
(function () {
  "use strict";

  var form = document.querySelector("[data-enquiry-form]");
  if (!form) return;

  var banner = document.querySelector("[data-enquiry-error]");
  var success = document.querySelector("[data-enquiry-success]");
  var submit = form.querySelector('button[type="submit"]');

  function setError(name, message) {
    var slot = form.querySelector('[data-error-for="' + name + '"]');
    var field = form.querySelector('[name="' + name + '"]');
    if (slot) slot.textContent = message || "";
    if (field) {
      if (message) field.setAttribute("aria-invalid", "true");
      else field.removeAttribute("aria-invalid");
    }
  }

  function clearErrors() {
    form.querySelectorAll("[data-error-for]").forEach(function (el) { el.textContent = ""; });
    form.querySelectorAll("[aria-invalid]").forEach(function (el) { el.removeAttribute("aria-invalid"); });
  }

  function showFailure(err, payload) {
    if (!banner) return;
    banner.hidden = false;
    banner.textContent = "";

    var line = document.createElement("p");
    line.style.margin = "0 0 .6rem";
    line.textContent = "Sorry — that did not send. " + (err && err.message ? err.message : "");
    banner.appendChild(line);

    var link = document.createElement("a");
    link.href = window.AvenoreApi.mailto(
      "partners@avenore.fund",
      "Partner enquiry — " + (payload.organisation || payload.name || ""),
      (payload.name ? "Name: " + payload.name + "\n" : "") +
        (payload.organisation ? "Organisation: " + payload.organisation + "\n" : "") +
        (payload.email ? "Email: " + payload.email + "\n" : "") +
        (payload.interest ? "Interest: " + payload.interest + "\n\n" : "\n") +
        (payload.message || "")
    );
    link.textContent = "Send the same details by email instead";
    link.style.textDecoration = "underline";
    banner.appendChild(link);

    banner.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    clearErrors();
    if (banner) banner.hidden = true;

    var data = {};
    form.querySelectorAll("input, select, textarea").forEach(function (el) {
      if (!el.name) return;
      data[el.name] = el.type === "checkbox" ? el.checked : el.value.trim();
    });

    var errors = [];
    if (!data.name || data.name.length < 2) { setError("name", "Please enter your name."); errors.push("name"); }
    if (!data.organisation || data.organisation.length < 2) { setError("organisation", "Please enter your organisation."); errors.push("organisation"); }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email || "")) { setError("email", "Enter a valid work email."); errors.push("email"); }
    if (!data.message || data.message.length < 20) { setError("message", "A sentence or two is plenty (20 characters minimum)."); errors.push("message"); }
    if (!data.consent) { setError("consent", "Please accept the privacy note."); errors.push("consent"); }
    if (errors.length) {
      var first = form.querySelector('[name="' + errors[0] + '"]');
      if (first) first.focus();
      return;
    }

    var payload = {
      name: data.name,
      organisation: data.organisation,
      email: data.email,
      interest: data.interest,
      message: data.message,
      consent: Boolean(data.consent),
      website_hp: data.website_hp || "",
      kind: "funding-partner",
      submitted_at: new Date().toISOString(),
      source: "web"
    };

    submit.disabled = true;
    var original = submit.innerHTML;
    submit.textContent = "Sending…";

    window.AvenoreApi.post("/api/enquiries", payload)
      .then(function () {
        form.hidden = true;
        if (success) {
          success.hidden = false;
          success.setAttribute("tabindex", "-1");
          success.focus({ preventScroll: true });
        }
      })
      .catch(function (err) {
        submit.disabled = false;
        submit.innerHTML = original;
        showFailure(err, payload);
      });
  });
})();
