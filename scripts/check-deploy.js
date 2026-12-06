#!/usr/bin/env node
/**
 * Check that a deployment is actually working — no SSH needed.
 *
 *   node scripts/check-deploy.js https://fund.example.com
 *   node scripts/check-deploy.js https://fund.example.com --token <ADMIN_TOKEN>
 *
 * Verifies: the site answers, /api/health responds, the apply page loads, and
 * (if you pass a token) that the admin API is reachable and the data directory
 * is writable — the one thing that silently breaks on managed hosting.
 */
"use strict";

const base = (process.argv[2] || "").replace(/\/+$/, "");
const tokenIndex = process.argv.indexOf("--token");
const token = tokenIndex > -1 ? process.argv[tokenIndex + 1] : "";

if (!base.startsWith("http")) {
  console.log("\nUsage: node scripts/check-deploy.js https://your-domain.com [--token ADMIN_TOKEN]\n");
  process.exit(1);
}

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  const mark = ok === true ? "OK  " : ok === false ? "FAIL" : "    ";
  console.log(`  ${mark} ${name}${detail ? "  — " + detail : ""}`);
}

async function get(path, headers) {
  const started = Date.now();
  const res = await fetch(base + path, { headers: headers || {}, redirect: "manual" });
  return { res, ms: Date.now() - started };
}

(async () => {
  console.log(`\nChecking ${base}\n`);

  // 1. Site
  try {
    const { res, ms } = await get("/");
    record("Site loads", res.ok, `HTTP ${res.status} in ${ms} ms`);
  } catch (err) {
    record("Site loads", false, err.message);
  }

  // 2. API
  let healthy = false;
  try {
    const { res, ms } = await get("/api/health");
    const body = res.ok ? await res.json() : null;
    healthy = Boolean(body && body.ok);
    record("API is running", healthy, healthy ? `service ${body.service}, ${ms} ms` : `HTTP ${res.status} — the Node process is not serving /api`);
  } catch (err) {
    record("API is running", false, err.message);
  }

  // 3. Pages that matter
  for (const [path, label] of [["/apply", "Apply page"], ["/track", "Tracking page"]]) {
    try {
      const { res } = await get(path);
      record(label, res.ok, `HTTP ${res.status}`);
    } catch (err) {
      record(label, false, err.message);
    }
  }

  // 4. HTTPS (informational for localhost)
  const isLocal = /localhost|127\.0\.0\.1/.test(base);
  if (!isLocal) {
    try {
      await get("/api/health");
      record("Served over HTTPS", base.startsWith("https://"), base.startsWith("https://") ? "certificate in place" : "add certbot / your host's TLS — visitors will get a browser warning");
    } catch {
      /* covered above */
    }
  }

  // 5. Admin + writable storage
  if (!token) {
    console.log("\n  (pass --token to also check the admin API and the data directory)");
  } else {
    try {
      const { res } = await get("/api/admin/health", { Authorization: `Bearer ${token}` });
      if (res.status === 401) {
        record("Admin API", false, "token rejected");
      } else if (res.status === 503) {
        record("Admin API", false, "ADMIN_TOKEN is not set on the server");
      } else if (res.ok) {
        const info = await res.json();
        record("Admin API", true, "token accepted");
        record(
          "Data directory writable",
          info.writable === true,
          info.writable
            ? `${info.data_dir} — ${info.files["applications.json"].records} application(s) stored`
            : `NOT writable: ${info.error} — applications will be lost`
        );
        if (info.writable && String(info.data_dir).startsWith("/tmp")) {
          record("Data directory is permanent", false, `${info.data_dir} is temporary — point DATA_DIR somewhere that survives deploys`);
        }
      } else {
        record("Admin API", false, `HTTP ${res.status}`);
      }
    } catch (err) {
      record("Admin API", false, err.message);
    }
  }

  const failed = results.filter((r) => r.ok === false).length;
  console.log("");
  if (failed === 0) {
    console.log("Everything checks out.\n");
  } else {
    console.log(`${failed} problem(s) above. Fix those before sending the link to anyone.\n`);
    process.exitCode = 1;
  }
})();
