/* Avenore Fund — site interactions */
(function () {
  "use strict";

  var doc = document;
  var reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  /* ---------- Current year ---------- */
  doc.querySelectorAll("[data-year]").forEach(function (el) {
    el.textContent = new Date().getFullYear();
  });

  /* ---------- Header state ---------- */
  var header = doc.querySelector(".site-header");
  function onScroll() {
    if (header) header.classList.toggle("is-scrolled", window.scrollY > 12);
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  /* ---------- Mobile drawer ---------- */
  var toggle = doc.querySelector(".nav__toggle");
  var drawer = doc.querySelector(".drawer");
  if (toggle && drawer) {
    var setDrawer = function (open) {
      toggle.setAttribute("aria-expanded", String(open));
      toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
      drawer.setAttribute("data-open", String(open));
      drawer.setAttribute("aria-hidden", String(!open));
      doc.body.classList.toggle("is-locked", open);
      if (open) {
        var first = drawer.querySelector("a, button");
        if (first) first.focus({ preventScroll: true });
      }
    };
    toggle.addEventListener("click", function () {
      setDrawer(toggle.getAttribute("aria-expanded") !== "true");
    });
    drawer.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", function () { setDrawer(false); });
    });
    doc.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && toggle.getAttribute("aria-expanded") === "true") {
        setDrawer(false);
        toggle.focus();
      }
    });
    window.addEventListener("resize", function () {
      if (window.innerWidth > 900 && toggle.getAttribute("aria-expanded") === "true") setDrawer(false);
    });
  }

  /* ---------- Reveal on scroll ---------- */
  var revealEls = doc.querySelectorAll(".reveal");
  if (revealEls.length) {
    if (reduceMotion || !("IntersectionObserver" in window)) {
      revealEls.forEach(function (el) { el.classList.add("is-visible"); });
    } else {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.06 });
      revealEls.forEach(function (el) { io.observe(el); });
    }
  }

  /* ---------- Count-up numbers ---------- */
  var counters = doc.querySelectorAll("[data-count]");
  if (counters.length) {
    var animate = function (el) {
      var target = parseFloat(el.getAttribute("data-count"));
      var decimals = parseInt(el.getAttribute("data-decimals") || "0", 10);
      var prefix = el.getAttribute("data-prefix") || "";
      var suffix = el.getAttribute("data-suffix") || "";
      if (reduceMotion) {
        el.textContent = prefix + target.toFixed(decimals) + suffix;
        return;
      }
      var start = null;
      var dur = 1300;
      var tick = function (now) {
        if (start === null) start = now;
        var p = Math.min(Math.max((now - start) / dur, 0), 1);
        var eased = 1 - Math.pow(1 - p, 3);
        el.textContent = prefix + (target * eased).toFixed(decimals) + suffix;
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
    if ("IntersectionObserver" in window) {
      var cio = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) { animate(entry.target); cio.unobserve(entry.target); }
        });
      }, { threshold: 0.5 });
      counters.forEach(function (el) { cio.observe(el); });
    } else {
      counters.forEach(animate);
    }
  }

  /* ---------- Portfolio filter ---------- */
  var filterBar = doc.querySelector("[data-filter-bar]");
  if (filterBar) {
    var cards = Array.prototype.slice.call(doc.querySelectorAll("[data-sector]"));
    var countEl = doc.querySelector("[data-filter-count]");
    var applyFilter = function (value) {
      var shown = 0;
      cards.forEach(function (card) {
        var sectors = (card.getAttribute("data-sector") || "").split(/\s+/);
        var match = value === "all" || sectors.indexOf(value) !== -1;
        card.hidden = !match;
        if (match) shown++;
      });
      if (countEl) countEl.textContent = shown + (shown === 1 ? " venture" : " ventures");
      filterBar.querySelectorAll(".chip").forEach(function (chip) {
        chip.setAttribute("aria-pressed", String(chip.getAttribute("data-filter") === value));
      });
    };
    filterBar.addEventListener("click", function (e) {
      var chip = e.target.closest(".chip");
      if (!chip) return;
      applyFilter(chip.getAttribute("data-filter"));
    });
    applyFilter("all");
  }

  /* ---------- Accordions ---------- */
  doc.querySelectorAll(".acc-trigger").forEach(function (trigger) {
    var panel = doc.getElementById(trigger.getAttribute("aria-controls"));
    if (!panel) return;
    var initiallyOpen = trigger.getAttribute("aria-expanded") === "true";
    panel.style.height = initiallyOpen ? "auto" : "0px";
    panel.setAttribute("aria-hidden", String(!initiallyOpen));
    trigger.addEventListener("click", function () {
      var open = trigger.getAttribute("aria-expanded") === "true";
      var group = trigger.closest(".accordion");
      if (group && group.hasAttribute("data-single")) {
        group.querySelectorAll(".acc-trigger").forEach(function (other) {
          if (other !== trigger && other.getAttribute("aria-expanded") === "true") {
            other.setAttribute("aria-expanded", "false");
            var op = doc.getElementById(other.getAttribute("aria-controls"));
            if (op) { op.style.height = "0px"; op.setAttribute("aria-hidden", "true"); }
          }
        });
      }
      trigger.setAttribute("aria-expanded", String(!open));
      panel.setAttribute("aria-hidden", String(open));
      panel.style.transition = "height .32s cubic-bezier(.22,.61,.36,1)";
      panel.style.height = open ? "0px" : (panel.scrollHeight ? panel.scrollHeight + "px" : "auto");
      if (!open) {
        window.setTimeout(function () {
          if (trigger.getAttribute("aria-expanded") === "true") panel.style.height = "auto";
        }, 340);
      }
    });
  });

  /* ---------- Newsletter ---------- */
  doc.querySelectorAll("[data-newsletter]").forEach(function (form) {
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var note = form.parentElement.querySelector("[data-newsletter-note]");
      var input = form.querySelector("input[type=email]");
      if (!input || !input.value) return;
      if (note) { note.textContent = "Thank you — you're on the list. We send one note a month, nothing more."; note.style.color = "#c9d6cd"; }
      form.reset();
    });
  });

  /* ---------- Backend read-out ----------
     Two silent failures cost real days here: a browser running a cached page,
     and an Apps Script deployment that is older than the site. Both are
     invisible from the outside, so every page that talks to the API prints
     one line saying which deployment answered (?path=health -> version). */
  var statusEls = doc.querySelectorAll("[data-system-status]");
  if (statusEls.length && window.AvenoreApi) {
    window.AvenoreApi.get("/api/health", {}).then(function (info) {
      var version = info && info.version ? String(info.version) : "";
      var box = null;
      statusEls.forEach(function (el) {
        el.hidden = false;
        if (!version) {
          el.className = "dash-note dash-note--old";
          el.textContent = "The form backend is an older deployment: it reports no version. Ask the site owner to redeploy Code.gs (Deploy \u2192 Manage deployments \u2192 New version).";
        } else if (version === "3") {
          el.className = "dash-note dash-note--ok";
          el.innerHTML = "";
          el.appendChild(doc.createTextNode("Backend live \u00b7 v3 \u00b7 this build issues random "));
          var code = doc.createElement("code");
          code.textContent = "REF-XXXX-XXXX";
          el.appendChild(code);
          el.appendChild(doc.createTextNode(" references."));
        } else {
          el.className = "dash-note dash-note--warn";
          el.textContent = "The form backend is running version " + version + ", which still numbers references in sequence. Deploy the current Code.gs (version 3) so new applications get random REF- references.";
        }
        box = el;
      });
      return box;
    }).catch(function () {
      statusEls.forEach(function (el) {
        el.hidden = false;
        el.className = "dash-note dash-note--old";
        el.textContent = "Could not reach the form backend from this browser. Check your connection, or open the /exec URL from config.js with ?path=health added.";
      });
    });
  }

  /* ---------- Active nav link ---------- */
  var path = (window.location.pathname.split("/").pop() || "index.html").replace(/\.html$/, "");
  doc.querySelectorAll(".nav__link, .drawer__link").forEach(function (link) {
    var href = (link.getAttribute("href") || "").split("#")[0].split("?")[0];
    var target = href.split("/").pop().replace(/\.html$/, "");
    if (target === path) link.setAttribute("aria-current", "page");
  });
})();
