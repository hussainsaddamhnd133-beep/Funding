/* ============================================================
   Avenore Fund — one HTTP layer for both backends
   ============================================================

   Every form on the site talks to this file, never to fetch() directly,
   so there is exactly one place that knows:

     - whether the backend is the Node server (relative /api/...) or a
       Google Apps Script /exec URL (API_BASE in config.js);
     - which route name the backend expects. server.js answers
       /api/applications, while Code.gs answers path=apply — the mapping
       lives in PATH_MAP below so the two can never drift apart again;
     - how to read the answer. Apps Script replies with HTTP 200 even when
       it is rejecting the request ("error" in the body), and a misconfigured
       deployment answers with an HTML sign-in page instead of JSON.

   Public surface: window.AvenoreApi.post / .get / .mailto / .configured
   ============================================================ */
(function () {
  "use strict";

  var CFG = window.AVENORE_CONFIG || {};
  var BASE = String(CFG.API_BASE || "").trim().replace(/\/+$/, "");
  var TIMEOUT_MS = 25000;

  /* Client route -> route name the Apps Script backend understands. */
  var PATH_MAP = {
    "/api/applications": "apply",
    "/api/apply": "apply",
    "/api/enquiries": "enquiry",
    "/api/enquiry": "enquiry",
    "/api/track": "track",
    "/api/health": "health"
  };

  function scriptPath(path) {
    var bare = String(path || "").split("?")[0].replace(/\/+$/, "");
    if (Object.prototype.hasOwnProperty.call(PATH_MAP, bare)) return PATH_MAP[bare];
    return bare.replace(/^\/api\//, "");
  }

  /* Apps Script sends HTML when "Who has access" is not "Anyone", when the
     deployment was deleted, or when the script itself throws before it can
     answer. None of that is JSON, so say something a human can act on. */
  function htmlHint(text, status) {
    var sample = String(text || "").slice(0, 400).toLowerCase();
    if (sample.indexOf("accounts.google.com") !== -1 || sample.indexOf("sign in") !== -1 || sample.indexOf("signin") !== -1) {
      return "Google is asking for a sign-in, so the form backend is not public. In Apps Script open Deploy \u2192 Manage deployments and set \"Who has access\" to \"Anyone\", then deploy a new version.";
    }
    if (status === 404) {
      return "The form backend was not found (404). Check the /exec URL in assets/js/config.js and that the Apps Script deployment still exists.";
    }
    if (status >= 500) {
      return "The form backend returned a server error (" + status + "). Open the Apps Script \u2192 Executions page to see what threw, then deploy a new version.";
    }
    return "The form backend answered with a web page instead of data (" + (status || "no status") + "). Usually this means the Apps Script URL in assets/js/config.js is wrong, or the deployment is not shared with \"Anyone\".";
  }

  function networkHint() {
    return "Could not reach the form backend. Check your connection and try again \u2014 if you are offline the draft is still saved in this browser.";
  }

  function readResponse(res) {
    return res.text().then(function (raw) {
      var text = String(raw == null ? "" : raw).trim();
      var body = null;

      if (text) {
        try { body = JSON.parse(text); } catch (e) { body = null; }
      }

      if (body === null || typeof body !== "object") {
        var err = new Error(htmlHint(text, res.status));
        err.status = res.status;
        throw err;
      }

      /* Code.gs replies 200 + {error} for validation problems, so an HTTP
         status alone is never enough to call a submission successful. */
      if (body.error) {
        var failure = new Error(String(body.error));
        failure.status = res.status;
        failure.fields = body.fields || [];
        throw failure;
      }
      if (body.ok === false) {
        var rejected = new Error("The server rejected that request.");
        rejected.status = res.status;
        rejected.fields = body.fields || [];
        throw rejected;
      }
      if (!res.ok) {
        var httpErr = new Error("Request failed (" + res.status + ").");
        httpErr.status = res.status;
        throw httpErr;
      }
      return body;
    });
  }

  function send(url, options) {
    var opts = options || {};
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    if (controller) opts.signal = controller.signal;

    var timer = window.setTimeout(function () {
      if (controller) controller.abort();
    }, TIMEOUT_MS);

    return fetch(url, opts)
      .then(readResponse)
      .catch(function (err) {
        if (err && err.name === "AbortError") {
          throw new Error("The form backend took too long to answer. Try again in a moment \u2014 your draft is safe.");
        }
        if (err && (err instanceof TypeError || err.name === "TypeError")) {
          throw new Error(networkHint());
        }
        throw err;
      })
      .then(function (body) {
        window.clearTimeout(timer);
        return body;
      }, function (err) {
        window.clearTimeout(timer);
        throw err;
      });
  }

  /* Ask the deployment what it can do. Runs only after a failure, so it costs
     nothing on the happy path — but it turns "Unknown path" into a sentence
     that names the real problem (old Code.gs deployed). */
  function diagnose() {
    return get("/api/health", {}).then(function (info) {
      if (!info || !info.version) {
        return "The Apps Script deployment is an old copy: it does not report a version. Paste the current integrations/google-apps-script/Code.gs and choose Deploy \u2192 Manage deployments \u2192 Version: New version.";
      }
      if (String(info.version) === "1") {
        return "The Apps Script deployment is version 1 (apply-only). Paste the current integrations/google-apps-script/Code.gs and choose Deploy \u2192 Manage deployments \u2192 Version: New version \u2014 the URL stays the same.";
      }
      return null;
    }).catch(function () { return null; });
  }

  function post(path, payload) {
    var data = payload || {};

    /* Same origin: the Node server understands the real /api/... routes. */
    if (!BASE) {
      return send(path, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(data)
      });
    }

    /* Apps Script: one endpoint, the route travels inside the body, and
       text/plain keeps the browser from sending a CORS preflight. */
    var body = {};
    Object.keys(data).forEach(function (key) { body[key] = data[key]; });
    body.path = scriptPath(path);

    return send(BASE, {
      method: "POST",
      mode: "cors",
      redirect: "follow",
      headers: { "Content-Type": "text/plain;charset=utf-8", Accept: "application/json" },
      body: JSON.stringify(body)
    });
  }

  function get(path, params) {
    var query = new URLSearchParams(params || {}).toString();

    if (!BASE) {
      return send(path + (query ? "?" + query : ""), {
        headers: { Accept: "application/json" }
      });
    }

    var p = { path: scriptPath(path) };
    Object.keys(params || {}).forEach(function (key) { p[key] = params[key]; });
    return send(BASE + "?" + new URLSearchParams(p).toString(), {
      mode: "cors",
      redirect: "follow",
      headers: { Accept: "application/json" }
    });
  }

  /* A mailto: fallback so a failed submission is never lost. Long bodies are
     trimmed because mail clients truncate silently beyond ~2,000 characters. */
  function mailto(to, subject, body) {
    var safeBody = String(body || "").slice(0, 1800);
    return "mailto:" + String(to || "") +
      "?subject=" + encodeURIComponent(subject || "Avenore Fund") +
      "&body=" + encodeURIComponent(safeBody);
  }

  window.AvenoreApi = {
    configured: Boolean(BASE),
    base: BASE,
    post: post,
    get: get,
    diagnose: diagnose,
    mailto: mailto
  };
})();
