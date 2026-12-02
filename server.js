/**
 * Avenore Fund — static site + application API.
 * Zero dependencies. Node 18+.
 *
 *   npm start            http://localhost:3000
 *   PORT=8080 npm start
 *
 * Applications are appended to data/applications.json.
 * Partner enquiries are appended to data/enquiries.json.
 */
"use strict";

const http = require("http");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "0.0.0.0";
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "";
const MAX_BODY = 96 * 1024;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".pdf": "application/pdf"
};

const CLEAN_ROUTES = new Set(["/", "/programs", "/portfolio", "/fellowship", "/funders", "/about", "/apply", "/credits"]);

const rateBuckets = new Map();

function rateLimit(ip, limit, windowMs) {
  const now = Date.now();
  const bucket = (rateBuckets.get(ip) || []).filter((t) => now - t < windowMs);
  bucket.push(now);
  rateBuckets.set(ip, bucket);
  return bucket.length <= limit;
}

function clientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length) return forwarded.split(",")[0].trim();
  return req.socket.remoteAddress || "unknown";
}

function securityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "img-src 'self' data:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "script-src 'self'",
      "connect-src 'self'",
      "base-uri 'self'",
      "form-action 'self'"
    ].join("; ")
  );
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error("Payload too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(Object.assign(new Error("Invalid JSON"), { status: 400 }));
      }
    });
    req.on("error", reject);
  });
}

async function ensureStore(file) {
  await fsp.mkdir(DATA_DIR, { recursive: true });
  const target = path.join(DATA_DIR, file);
  try {
    await fsp.access(target);
  } catch {
    await fsp.writeFile(target, "[]\n", "utf8");
  }
  return target;
}

async function appendRecord(file, record) {
  const target = await ensureStore(file);
  let list = [];
  try {
    const raw = await fsp.readFile(target, "utf8");
    list = JSON.parse(raw);
    if (!Array.isArray(list)) list = [];
  } catch {
    list = [];
  }
  const seq = list.length + 1;
  const year = new Date().getFullYear();
  record.reference = record.reference || `AVN-${year}-${String(seq).padStart(4, "0")}`;
  record.id = crypto.randomUUID();
  list.push(record);
  const tmp = `${target}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(list, null, 2) + "\n", "utf8");
  await fsp.rename(tmp, target);
  return record;
}

function clean(value, max = 2000) {
  return String(value == null ? "" : value).replace(/\s+/g, " ").trim().slice(0, max);
}

function cleanMultiline(value, max = 5000) {
  return String(value == null ? "" : value).replace(/\r\n/g, "\n").trim().slice(0, max);
}

const TRACKS = new Set(["discovery", "proof", "scale", "fellowship"]);

function validateApplication(payload) {
  const errors = [];
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const data = {
    track: clean(payload.track, 40).toLowerCase(),
    name: clean(payload.name, 120),
    email: clean(payload.email, 200),
    phone: clean(payload.phone, 40),
    country: clean(payload.country, 80),
    organisation: clean(payload.organisation, 160),
    role: clean(payload.role, 120),
    website: clean(payload.website, 300),
    project: clean(payload.project, 160),
    summary: clean(payload.summary, 200),
    problem: cleanMultiline(payload.problem),
    solution: cleanMultiline(payload.solution),
    amount: clean(payload.amount, 60),
    stage: clean(payload.stage, 80),
    reach: clean(payload.reach, 20),
    evidence: clean(payload.evidence, 600),
    use_of_funds: cleanMultiline(payload.use_of_funds),
    consent_accuracy: payload.consent_accuracy === true || payload.consent_accuracy === "Yes",
    consent_privacy: payload.consent_privacy === true || payload.consent_privacy === "Yes",
    consent_updates: payload.consent_updates === true || payload.consent_updates === "Yes",
    time_on_form_seconds: Number(payload.time_on_form_seconds) || null
  };

  if (!TRACKS.has(data.track)) errors.push("track");
  if (data.name.length < 2) errors.push("name");
  if (!emailOk.test(data.email)) errors.push("email");
  if (data.country.length < 2) errors.push("country");
  if (data.role.length < 2) errors.push("role");
  if (data.project.length < 2) errors.push("project");
  if (data.summary.length < 15) errors.push("summary");
  if (data.problem.length < 40) errors.push("problem");
  if (data.solution.length < 40) errors.push("solution");
  if (!data.stage) errors.push("stage");
  if (data.reach === "" || Number.isNaN(Number(data.reach))) errors.push("reach");
  if (data.evidence.length < 3) errors.push("evidence");
  if (data.use_of_funds.length < 30) errors.push("use_of_funds");
  if (data.track !== "fellowship" && !data.amount) errors.push("amount");
  if (!data.consent_accuracy) errors.push("consent_accuracy");
  if (!data.consent_privacy) errors.push("consent_privacy");

  return { data, errors };
}

async function handleApplication(req, res) {
  const ip = clientIp(req);
  if (!rateLimit("app:" + ip, 6, 60 * 60 * 1000)) {
    return sendJson(res, 429, { error: "Too many submissions from this address. Please try again later." });
  }
  const payload = await readBody(req);

  // Honeypot: real browsers never fill this hidden field.
  if (clean(payload.website_hp, 200)) {
    return sendJson(res, 201, { ok: true, reference: "AVN-RECEIVED" });
  }

  const { data, errors } = validateApplication(payload);
  if (errors.length) {
    return sendJson(res, 422, {
      error: "Some required fields are missing or invalid.",
      fields: [...new Set(errors)]
    });
  }

  data.submitted_at = new Date().toISOString();
  data.ip_hash = crypto.createHash("sha256").update(ip + (process.env.IP_SALT || "avenore")).digest("hex").slice(0, 16);
  data.user_agent = clean(req.headers["user-agent"], 300);
  data.status = "new";

  const saved = await appendRecord("applications.json", data);
  return sendJson(res, 201, { ok: true, reference: saved.reference, received_at: saved.submitted_at });
}

async function handleEnquiry(req, res) {
  const ip = clientIp(req);
  if (!rateLimit("enq:" + ip, 6, 60 * 60 * 1000)) {
    return sendJson(res, 429, { error: "Too many submissions from this address. Please try again later." });
  }
  const payload = await readBody(req);
  if (clean(payload.website_hp, 200)) return sendJson(res, 201, { ok: true });

  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const data = {
    kind: clean(payload.kind, 40) || "enquiry",
    name: clean(payload.name, 120),
    organisation: clean(payload.organisation, 160),
    email: clean(payload.email, 200),
    interest: clean(payload.interest, 60),
    message: cleanMultiline(payload.message, 4000),
    submitted_at: new Date().toISOString(),
    ip_hash: crypto.createHash("sha256").update(ip + (process.env.IP_SALT || "avenore")).digest("hex").slice(0, 16)
  };
  const errors = [];
  if (data.name.length < 2) errors.push("name");
  if (data.organisation.length < 2) errors.push("organisation");
  if (!emailOk.test(data.email)) errors.push("email");
  if (data.message.length < 20) errors.push("message");
  if (errors.length) return sendJson(res, 422, { error: "Please complete the required fields.", fields: errors });

  const saved = await appendRecord("enquiries.json", data);
  return sendJson(res, 201, { ok: true, reference: saved.reference });
}

async function handleAdmin(req, res, url) {
  if (!ADMIN_TOKEN) return sendJson(res, 404, { error: "Not found" });
  const auth = req.headers.authorization || "";
  if (auth !== `Bearer ${ADMIN_TOKEN}`) return sendJson(res, 401, { error: "Unauthorised" });

  const which = url.pathname.endsWith("enquiries") ? "enquiries.json" : "applications.json";
  const target = await ensureStore(which);
  const raw = await fsp.readFile(target, "utf8");
  sendJson(res, 200, { data: JSON.parse(raw) });
}

async function serveStatic(req, res, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400).end("Bad request");
    return;
  }

  let filePath;
  if (CLEAN_ROUTES.has(pathname)) {
    filePath = pathname === "/" ? "index.html" : `${pathname.slice(1)}.html`;
  } else if (pathname === "/404") {
    filePath = "404.html";
  } else {
    filePath = pathname.replace(/^\/+/, "");
  }

  const resolved = path.resolve(PUBLIC_DIR, filePath);
  if (!resolved.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403).end("Forbidden");
    return;
  }

  let stat;
  try {
    stat = await fsp.stat(resolved);
  } catch {
    stat = null;
  }

  if (!stat || !stat.isFile()) {
    const notFound = path.join(PUBLIC_DIR, "404.html");
    try {
      const html = await fsp.readFile(notFound);
      res.writeHead(404, { "Content-Type": "text/html; charset=utf-8", "Content-Length": html.length });
      res.end(req.method === "HEAD" ? undefined : html);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found");
    }
    return;
  }

  const ext = path.extname(resolved).toLowerCase();
  const type = MIME[ext] || "application/octet-stream";
  const cache = ext === ".html" ? "no-cache" : "public, max-age=86400";
  res.writeHead(200, {
    "Content-Type": type,
    "Content-Length": stat.size,
    "Cache-Control": cache,
    "Last-Modified": stat.mtime.toUTCString()
  });
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(resolved).pipe(res);
}

const server = http.createServer(async (req, res) => {
  securityHeaders(res);

  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  } catch {
    res.writeHead(400).end("Bad request");
    return;
  }

  try {
    if (url.pathname === "/api/health") {
      return sendJson(res, 200, { ok: true, service: "avenore.fund", time: new Date().toISOString() });
    }

    if (url.pathname === "/api/applications" && req.method === "POST") return await handleApplication(req, res);
    if (url.pathname === "/api/enquiries" && req.method === "POST") return await handleEnquiry(req, res);
    if (url.pathname === "/api/applications" && req.method === "GET") return await handleAdmin(req, res, url);
    if (url.pathname === "/api/enquiries" && req.method === "GET") return await handleAdmin(req, res, url);

    if (url.pathname.startsWith("/api/")) {
      return sendJson(res, 404, { error: "Unknown endpoint" });
    }

    if (req.method !== "GET" && req.method !== "HEAD") {
      return sendJson(res, 405, { error: "Method not allowed" });
    }

    return await serveStatic(req, res, url);
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error("[avenore]", err);
    if (!res.headersSent) {
      return sendJson(res, status, { error: status >= 500 ? "Server error" : err.message });
    }
    res.end();
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Avenore Fund running on http://${HOST}:${PORT}`);
  console.log(`Data directory: ${DATA_DIR}`);
  console.log(ADMIN_TOKEN ? "Admin API: enabled" : "Admin API: disabled (set ADMIN_TOKEN to enable)");
});

module.exports = server;
