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

/* Managed hosts usually inject PORT. Some (Passenger-based shared hosting)
   pass a socket path instead, and some give a PORT that is already a string
   with whitespace — normalise both. */
const RAW_PORT = String(process.env.PORT || "3000").trim();
const PORT = /^\d+$/.test(RAW_PORT) ? Number(RAW_PORT) : RAW_PORT;
const HOST = process.env.HOST || "0.0.0.0";
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "";
const MAX_BODY = 96 * 1024;

/* Admin sessions: an HttpOnly cookie signed with HMAC-SHA256.
   The secret is derived from ADMIN_TOKEN, so rotating the token signs everyone out. */
const ADMIN_COOKIE = "avn_admin";
const ADMIN_HEADER = "x-requested-with";
const ADMIN_HEADER_VALUE = "avenore-admin";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const loginFailures = new Map(); // ip -> [timestamps of failed logins]
const ADMIN_SESSION_SECRET =
  process.env.ADMIN_SESSION_SECRET ||
  crypto.createHash("sha256")
    .update(`avenore-admin-session:${ADMIN_TOKEN || "disabled"}:${process.env.IP_SALT || "avenore"}`)
    .digest();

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

const CLEAN_ROUTES = new Set(["/", "/programs", "/portfolio", "/fellowship", "/funders", "/about", "/apply", "/credits", "/track", "/admin"]);

const rateBuckets = new Map();

function rateLimit(ip, limit, windowMs) {
  const now = Date.now();
  const bucket = (rateBuckets.get(ip) || []).filter((t) => now - t < windowMs);
  bucket.push(now);
  rateBuckets.set(ip, bucket);
  return bucket.length <= limit;
}

/* Behind a proxy (Render, Railway, Fly, nginx) X-Forwarded-For holds the real
   client IP — but only if we TRUST the proxy. Otherwise anyone can send their
   own header and dodge the per-IP rate limits, so it is opt-in. */
const TRUST_PROXY = /^(1|true|yes)$/i.test(String(process.env.TRUST_PROXY || ""));

function clientIp(req) {
  if (TRUST_PROXY) {
    const forwarded = req.headers["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded.length) {
      const first = forwarded.split(",")[0].trim();
      if (first) return first;
    }
    const real = req.headers["x-real-ip"];
    if (typeof real === "string" && real.trim()) return real.trim();
  }
  return req.socket.remoteAddress || "unknown";
}

function isHttps(req) {
  if (process.env.ADMIN_COOKIE_SECURE === "1") return true;
  const proto = String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  return proto === "https" || Boolean(req.socket && req.socket.encrypted);
}

function securityHeaders(req, res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  if (isHttps(req)) {
    res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  res.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "img-src 'self' data:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
      "script-src 'self'",
      // script.google.com is only contacted if config.js points API_BASE there.
      "connect-src 'self' https://script.google.com https://script.googleusercontent.com",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "object-src 'none'"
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

/* ---------- Storage: plain JSON files, no database ----------
   Every mutation goes through withStore(), which serialises read-modify-write
   per file so two simultaneous submissions cannot overwrite each other.
   Writes land in a temp file and are renamed, so a crash mid-write never
   leaves a truncated applications.json behind. */

const storeQueues = new Map();

function withStore(file, fn) {
  const previous = storeQueues.get(file) || Promise.resolve();
  const run = previous.then(fn, fn);
  // Keep the chain alive even if this caller throws.
  storeQueues.set(file, run.catch(() => {}));
  return run;
}

/* Filesystem checks must never hang: mkdir on a broken mount can block
   indefinitely, which would freeze the whole process. */
function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(label + " timed out")), ms).unref())
  ]);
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

/* Public reference: REF-XXXX-XXXX, random.
   Deliberately not sequential — a numbered reference would tell every
   applicant how many others applied, in what order, and in which year.
   The alphabet drops 0/O/1/I/L so a reference can be read out loud or
   typed from a phone call without ambiguity. 31^8 (~8.5e11) combinations,
   and a collision is checked against every reference already issued. */
const REF_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const REF_LENGTH = 8;

function randomBlock(length) {
  let out = "";
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i += 1) {
    // 248 = largest multiple of 31 below 256, so modulo stays unbiased.
    let b = bytes[i];
    while (b >= 248) b = crypto.randomBytes(1)[0];
    out += REF_ALPHABET[b % REF_ALPHABET.length];
  }
  return out;
}

function newReference(taken) {
  const used = taken instanceof Set ? taken : new Set((taken || []).map((r) => String(r && r.reference ? r.reference : r).toUpperCase()));
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const code = `REF-${randomBlock(4)}-${randomBlock(4)}`;
    if (!used.has(code)) return code;
  }
  // Astronomically unlikely; a longer code keeps the guarantee absolute.
  return `REF-${randomBlock(6)}-${randomBlock(6)}`;
}

/* Old AVN-YYYY-NNNN records still resolve; only new ones use the random form. */
function nextReference(list) {
  return newReference(list);
}

function appendRecord(file, record) {
  return withStore(file, async () => {
    const target = await ensureStore(file);
    let list = [];
    try {
      const raw = await fsp.readFile(target, "utf8");
      list = JSON.parse(raw);
      if (!Array.isArray(list)) list = [];
    } catch {
      list = [];
    }
    record.reference = record.reference || nextReference(list);
    record.order = record.order || list.length + 1; // internal only, never returned to applicants
    record.id = crypto.randomUUID();
    list.push(record);
    const tmp = `${target}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(list, null, 2) + "\n", "utf8");
    await fsp.rename(tmp, target);
    return record;
  });
}

function clean(value, max = 2000) {
  return String(value == null ? "" : value).replace(/\s+/g, " ").trim().slice(0, max);
}

function cleanMultiline(value, max = 5000) {
  return String(value == null ? "" : value).replace(/\r\n/g, "\n").trim().slice(0, max);
}

const TRACKS = new Set(["discovery", "proof", "scale", "fellowship"]);
const TRACK_LABELS = {
  discovery: "Discovery",
  proof: "Proof",
  scale: "Scale",
  fellowship: "Fellowship"
};

/* Application workflow. Public (client-facing) stages only — internal notes stay private. */
const STAGES = [
  { key: "received",  label: "Application received",      desc: "Your application is in the queue and has been logged." },
  { key: "screening", label: "Eligibility screening",     desc: "A programme partner is checking it against the track criteria." },
  { key: "review",    label: "Under review",              desc: "The review team is reading the full application." },
  { key: "interview", label: "Interview stage",           desc: "Shortlisted — a 30-minute call is being scheduled." },
  { key: "diligence", label: "Due diligence",             desc: "References, documents and site checks are underway." },
  { key: "panel",     label: "Panel decision",            desc: "Waiting on the decision panel." },
  { key: "approved",  label: "Approved",                  desc: "Congratulations — your application has been approved." },
  { key: "rejected",  label: "Not successful",            desc: "This application was not taken forward this round." }
];
const STAGE_KEYS = STAGES.map((s) => s.key);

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
  // Phone is mandatory: the applicant must be contactable and can track by it.
  if (!/^[+]?[0-9][0-9\s().-]{6,}$/.test(data.phone)) errors.push("phone");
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
  data.status = "received";
  data.track_label = TRACK_LABELS[data.track] || data.track;
  data.history = [{ status: "received", at: data.submitted_at, note: "", by: "system" }];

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

/* ---------- Admin session handling ---------- */

function parseCookies(header) {
  const out = {};
  String(header || "").split(";").forEach((part) => {
    const i = part.indexOf("=");
    if (i < 0) return;
    const k = part.slice(0, i).trim();
    if (k) out[k] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

function signSession(payload) {
  return crypto.createHmac("sha256", ADMIN_SESSION_SECRET).update(payload).digest("base64url");
}

/* Value the cookie carries: <issued-at>.<hmac> */
function issueSession() {
  const issued = Date.now().toString(36);
  return `${issued}.${signSession(issued)}`;
}

/* Stateless sessions survive a restart, so logout revokes the exact cookie
   value until the session would have expired anyway. */
const revokedSessions = new Map(); // cookie value -> expiry timestamp

function revokeSession(value) {
  const age = sessionAgeMs(value);
  if (age === null) return;
  revokedSessions.set(value, Date.now() + (SESSION_TTL_MS - age));
  if (revokedSessions.size > 5000) {
    const now = Date.now();
    for (const [k, exp] of revokedSessions) if (exp <= now) revokedSessions.delete(k);
  }
}

function sessionAgeMs(value) {
  const [issued, sig] = String(value || "").split(".");
  if (!issued || !sig) return null;
  const expected = signSession(issued);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const ms = Date.now() - parseInt(issued, 36);
  if (!Number.isFinite(ms) || ms < 0 || ms > SESSION_TTL_MS) return null;
  return ms;
}

function sessionCookie(req, value, maxAgeSeconds) {
  const parts = [
    `${ADMIN_COOKIE}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${maxAgeSeconds}`
  ];
  if (isHttps(req)) parts.push("Secure");
  return parts.join("; ");
}

function timingSafeEqualString(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  if (bufA.length !== bufB.length) {
    // Still burn a comparison so a wrong-length guess costs the same.
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/* Same-origin check for state-changing admin calls (defence in depth on top of SameSite=Strict). */
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // non-browser client, e.g. curl with a bearer token
  let host;
  try {
    host = new URL(origin).host;
  } catch {
    return false;
  }
  return host === req.headers.host;
}

function requireAdmin(req, res, options) {
  const opts = options || {};
  if (!ADMIN_TOKEN) {
    sendJson(res, 503, { error: "Admin is disabled. Set ADMIN_TOKEN on the server." });
    return false;
  }

  // Scripts and the command line may keep using a bearer token.
  const auth = String(req.headers.authorization || "");
  if (auth.startsWith("Bearer ")) {
    if (opts.mutating && !sameOrigin(req)) {
      sendJson(res, 403, { error: "Cross-origin request blocked" });
      return false;
    }
    if (!timingSafeEqualString(auth.slice(7), ADMIN_TOKEN)) {
      sendJson(res, 401, { error: "Unauthorised" });
      return false;
    }
    return true;
  }

  // Browsers use the signed, HttpOnly session cookie.
  const cookies = parseCookies(req.headers.cookie);
  const sessionValue = cookies[ADMIN_COOKIE];
  if (sessionAgeMs(sessionValue) === null || revokedSessions.has(sessionValue)) {
    sendJson(res, 401, { error: "Not signed in" });
    return false;
  }

  if (opts.mutating) {
    if (!sameOrigin(req)) {
      sendJson(res, 403, { error: "Cross-origin request blocked" });
      return false;
    }
    if (req.headers[ADMIN_HEADER] !== ADMIN_HEADER_VALUE) {
      sendJson(res, 403, { error: "Missing request header" });
      return false;
    }
  }
  return true;
}

/* Brute-force guard: 8 wrong tokens per IP per 15 minutes, then a lockout window. */
function loginBlocked(ip) {
  const now = Date.now();
  const hits = (loginFailures.get(ip) || []).filter((t) => now - t < 15 * 60 * 1000);
  loginFailures.set(ip, hits);
  return hits.length >= 8;
}

function recordLoginFailure(ip) {
  const hits = loginFailures.get(ip) || [];
  hits.push(Date.now());
  loginFailures.set(ip, hits);
}

async function handleAdminLogin(req, res) {
  if (!ADMIN_TOKEN) {
    return sendJson(res, 503, { error: "Admin is disabled. Set ADMIN_TOKEN on the server." });
  }
  const ip = clientIp(req);
  if (loginBlocked(ip)) {
    return sendJson(res, 429, { error: "Too many attempts. Try again in 15 minutes." });
  }

  const payload = await readBody(req);
  if (!timingSafeEqualString(payload.token, ADMIN_TOKEN)) {
    recordLoginFailure(ip);
    // Deliberately vague: never confirm whether the token exists.
    return sendJson(res, 401, { error: "That token was rejected." });
  }

  loginFailures.delete(ip);
  const value = issueSession();
  res.setHeader("Set-Cookie", sessionCookie(req, value, Math.floor(SESSION_TTL_MS / 1000)));
  return sendJson(res, 200, { ok: true, expires_in: Math.floor(SESSION_TTL_MS / 1000) });
}

function handleAdminLogout(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  revokeSession(cookies[ADMIN_COOKIE]);
  res.setHeader("Set-Cookie", sessionCookie(req, "", 0));
  return sendJson(res, 200, { ok: true });
}

/* Who am I — used by the panel on load instead of storing the token. */
function handleAdminSession(req, res) {
  if (!requireAdmin(req, res)) return;
  const cookies = parseCookies(req.headers.cookie);
  const age = sessionAgeMs(cookies[ADMIN_COOKIE]);
  return sendJson(res, 200, {
    ok: true,
    mode: age === null ? "bearer" : "cookie",
    expires_in: age === null ? null : Math.max(0, Math.floor((SESSION_TTL_MS - age) / 1000))
  });
}

async function readStore(file) {
  const target = await ensureStore(file);
  try {
    const raw = await fsp.readFile(target, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStore(file, list) {
  return withStore(file, async () => {
    const target = await ensureStore(file);
    const tmp = `${target}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(list, null, 2) + "\n", "utf8");
    await fsp.rename(tmp, target);
  });
}

/* Public tracking: reference + the email or phone used on the application. */
async function handleTrack(req, res, url) {
  const ip = clientIp(req);
  if (!rateLimit("track:" + ip, 40, 15 * 60 * 1000)) {
    return sendJson(res, 429, { error: "Too many lookups. Please wait a few minutes." });
  }

  if (req.method === "GET") {
    const reference = clean(url.searchParams.get("ref"), 40).toUpperCase();
    const contact = clean(url.searchParams.get("contact"), 200).toLowerCase();
    if (!reference || !contact) {
      return sendJson(res, 400, { error: "Provide both a reference and the email or phone used to apply." });
    }
    const list = await readStore("applications.json");
    const found = list.find((a) => {
      if (String(a.reference || "").toUpperCase() !== reference) return false;
      const email = String(a.email || "").toLowerCase();
      const phone = String(a.phone || "").replace(/[^0-9]/g, "");
      const given = contact.replace(/[^0-9]/g, "");
      return email === contact || (given.length >= 6 && phone === given);
    });
    if (!found) return sendJson(res, 404, { error: "No application matched that reference and contact details." });
    return sendJson(res, 200, { ok: true, application: publicView(found) });
  }

  return sendJson(res, 405, { error: "Method not allowed" });
}

/* Legacy/unknown statuses read as "received" so nothing 500s on old records. */
function normalStatus(a) {
  const s = String(a.status || "").toLowerCase();
  return STAGE_KEYS.includes(s) ? s : "received";
}

/* Only ever expose client-safe fields — never ip_hash, user_agent or internal metadata. */
function publicView(a) {
  const status = normalStatus(a);
  const stageIndex = STAGE_KEYS.indexOf(status);
  return {
    reference: a.reference,
    name: a.name,
    project: a.project,
    track: a.track,
    track_label: a.track_label || TRACK_LABELS[a.track] || a.track,
    submitted_at: a.submitted_at,
    status,
    stage_index: stageIndex < 0 ? 0 : stageIndex,
    stages: STAGES,
    history: Array.isArray(a.history) ? a.history : [],
    decision_note: a.decision_note || "",
    updated_at: a.updated_at || a.submitted_at
  };
}

/* Admin sees everything the applicant submitted, plus internal metadata. */
function adminView(a) {
  return { ...a, track_label: a.track_label || TRACK_LABELS[a.track] || a.track, status: normalStatus(a) };
}

/* ---------- Data portability: everything exports to CSV, no vendor lock-in ---------- */

function csvCell(value) {
  const v = value == null ? "" : String(value);
  return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

function toCsv(rows, columns) {
  const head = columns.map((c) => csvCell(c.label)).join(",");
  const body = rows.map((row) => columns.map((c) => csvCell(c.get(row))).join(",")).join("\n");
  return `${head}\n${body}\n`;
}

const APPLICATION_COLUMNS = [
  ["reference", (r) => r.reference],
  ["submitted_at", (r) => r.submitted_at],
  ["status", (r) => r.status],
  ["track", (r) => r.track_label || r.track],
  ["name", (r) => r.name],
  ["email", (r) => r.email],
  ["phone", (r) => r.phone],
  ["country", (r) => r.country],
  ["organisation", (r) => r.organisation],
  ["role", (r) => r.role],
  ["website", (r) => r.website],
  ["project", (r) => r.project],
  ["summary", (r) => r.summary],
  ["amount", (r) => r.amount],
  ["stage", (r) => r.stage],
  ["reach", (r) => r.reach],
  ["problem", (r) => r.problem],
  ["solution", (r) => r.solution],
  ["evidence", (r) => r.evidence],
  ["use_of_funds", (r) => r.use_of_funds],
  ["decision_note", (r) => r.decision_note],
  ["updated_at", (r) => r.updated_at]
].map(([key, get]) => ({ label: key, get }));

const ENQUIRY_COLUMNS = [
  ["reference", (r) => r.reference],
  ["submitted_at", (r) => r.submitted_at],
  ["kind", (r) => r.kind],
  ["name", (r) => r.name],
  ["organisation", (r) => r.organisation],
  ["email", (r) => r.email],
  ["interest", (r) => r.interest],
  ["message", (r) => r.message]
].map(([key, get]) => ({ label: key, get }));

async function handleAdminExport(req, res, url) {
  if (!requireAdmin(req, res)) return;
  const which = url.pathname.includes("enquir") ? "enquiries.json" : "applications.json";
  const rows = (await readStore(which))
    .map(adminView)
    .sort((a, b) => String(a.submitted_at).localeCompare(String(b.submitted_at)));
  const csv = toCsv(rows, which === "enquiries.json" ? ENQUIRY_COLUMNS : APPLICATION_COLUMNS);
  const stamp = new Date().toISOString().slice(0, 10);
  res.writeHead(200, {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="${which.replace(".json", "")}-${stamp}.csv"`,
    "Cache-Control": "no-store"
  });
  res.end("\uFEFF" + csv); // BOM so Excel opens UTF-8 correctly
}

/* A lightweight backup: download the raw JSON, keep it wherever you like. */
async function handleAdminBackup(req, res) {
  if (!requireAdmin(req, res)) return;
  const applications = await readStore("applications.json");
  const enquiries = await readStore("enquiries.json");
  const payload = {
    exported_at: new Date().toISOString(),
    applications: Array.isArray(applications) ? applications.length : 0,
    enquiries: Array.isArray(enquiries) ? enquiries.length : 0,
    data: { applications: Array.isArray(applications) ? applications : [], enquiries: Array.isArray(enquiries) ? enquiries : [] }
  };
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  res.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Disposition": `attachment; filename="avenore-backup-${stamp}.json"`,
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload, null, 2));
}

/* Cheap poll target for the panel: how many applications exist right now. */
async function handleAdminCount(req, res) {
  if (!requireAdmin(req, res)) return;
  const applications = await readStore("applications.json");
  const enquiries = await readStore("enquiries.json");
  return sendJson(res, 200, {
    ok: true,
    total: Array.isArray(applications) ? applications.length : 0,
    enquiries: Array.isArray(enquiries) ? enquiries.length : 0
  });
}

/* Storage health: is the data directory writable, how much is stored. */
async function handleAdminHealth(req, res) {
  if (!requireAdmin(req, res)) return;
  const info = { ok: true, data_dir: path.resolve(DATA_DIR), files: {} };
  try {
    await withTimeout(fsp.mkdir(DATA_DIR, { recursive: true }), 4000, "mkdir");
    const probe = path.join(DATA_DIR, `.write-test-${process.pid}`);
    await withTimeout(fsp.writeFile(probe, "ok"), 4000, "write");
    await withTimeout(fsp.rm(probe, { force: true }), 4000, "cleanup");
    info.writable = true;
  } catch (err) {
    info.writable = false;
    info.error = err.message;
  }
  for (const file of ["applications.json", "enquiries.json"]) {
    try {
      const target = path.join(DATA_DIR, file);
      const stat = await fsp.stat(target);
      const rows = await readStore(file);
      info.files[file] = { bytes: stat.size, records: rows.length, modified_at: stat.mtime.toISOString() };
    } catch {
      info.files[file] = { bytes: 0, records: 0, modified_at: null };
    }
  }
  info.admin_token_set = Boolean(ADMIN_TOKEN);
  info.uptime_seconds = Math.round(process.uptime());
  return sendJson(res, 200, info);
}

async function handleAdminList(req, res, url) {
  if (!requireAdmin(req, res)) return;
  const which = url.pathname.includes("/enquiries") ? "enquiries.json" : "applications.json";
  const list = await readStore(which);
  const q = clean(url.searchParams.get("q"), 80).toLowerCase();
  const status = clean(url.searchParams.get("status"), 40);
  let filtered = list;
  if (q) {
    filtered = filtered.filter((row) =>
      [row.reference, row.name, row.email, row.phone, row.project, row.country, row.organisation]
        .filter(Boolean).join(" ").toLowerCase().includes(q));
  }
  if (status) filtered = filtered.filter((row) => (row.status || "") === status);
  const counts = {};
  for (const row of list) {
    const key = normalStatus(row);
    counts[key] = (counts[key] || 0) + 1;
  }
  filtered = filtered.slice().reverse();
  sendJson(res, 200, {
    ok: true,
    total: list.length,
    shown: filtered.length,
    stages: STAGES,
    counts,
    data: filtered.map(adminView)
  });
}

async function handleAdminUpdate(req, res, url) {
  if (!requireAdmin(req, res, { mutating: true })) return;
  const reference = clean(url.searchParams.get("ref"), 40).toUpperCase();
  if (!reference) return sendJson(res, 400, { error: "Missing ref" });

  const payload = await readBody(req);
  const nextStatus = clean(payload.status, 40).toLowerCase();
  if (!STAGE_KEYS.includes(nextStatus)) {
    return sendJson(res, 422, { error: "Unknown status", allowed: STAGE_KEYS });
  }

  // `note` is the sentence the applicant reads on /track. Sending "" clears it.
  const hasNote = "note" in payload || "decision_note" in payload;
  const note = cleanMultiline(hasNote ? (payload.note ?? payload.decision_note) : "", 1200);
  const by = clean(payload.by, 80) || "admin";

  // Re-read inside the lock so two admins editing at once cannot overwrite
  // each other's history entries.
  const updated = await withStore("applications.json", async () => {
    const list = await readStore("applications.json");
    const idx = list.findIndex((a) => String(a.reference || "").toUpperCase() === reference);
    if (idx === -1) return null;

    const app = list[idx];
    app.status = nextStatus;
    app.updated_at = new Date().toISOString();
    if (hasNote) app.decision_note = note;
    app.history = Array.isArray(app.history) ? app.history : [];
    app.history.push({ status: nextStatus, at: app.updated_at, note: note || "", by });

    list[idx] = app;
    await writeStore("applications.json", list);
    return app;
  });

  if (!updated) return sendJson(res, 404, { error: "Application not found" });
  return sendJson(res, 200, { ok: true, application: publicView(updated) });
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
  // The admin panel is served only when the API is enabled, and never cached.
  const isAdminPage = pathname === "/admin" || pathname === "/admin.html";
  if (isAdminPage && !ADMIN_TOKEN) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found");
    return;
  }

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
  const cache = isAdminPage ? "no-store" : "no-cache";
  if (isAdminPage) res.setHeader("X-Robots-Tag", "noindex, nofollow");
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
  securityHeaders(req, res);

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

    if (url.pathname === "/api/admin/session" && req.method === "GET") return handleAdminSession(req, res);
    if (url.pathname === "/api/admin/login" && req.method === "POST") return await handleAdminLogin(req, res);
    if (url.pathname === "/api/admin/logout" && req.method === "POST") return handleAdminLogout(req, res);

    if (url.pathname === "/api/applications" && req.method === "POST") return await handleApplication(req, res);
    if (url.pathname === "/api/enquiries" && req.method === "POST") return await handleEnquiry(req, res);
    if (url.pathname === "/api/track" && req.method === "GET") return await handleTrack(req, res, url);
    if (url.pathname === "/api/admin/applications" && req.method === "GET") return await handleAdminList(req, res, url);
    if (url.pathname === "/api/admin/enquiries" && req.method === "GET") return await handleAdminList(req, res, url);
    if (url.pathname === "/api/admin/status" && req.method === "POST") return await handleAdminUpdate(req, res, url);
    if (url.pathname === "/api/admin/backup" && req.method === "GET") return await handleAdminBackup(req, res);
    if (url.pathname === "/api/admin/health" && req.method === "GET") return await handleAdminHealth(req, res);
    if (url.pathname === "/api/admin/count" && req.method === "GET") return await handleAdminCount(req, res);
    if ((url.pathname === "/api/admin/export" || url.pathname === "/api/admin/export/enquiries") && req.method === "GET") {
      return await handleAdminExport(req, res, url);
    }
    // Back-compat: the old admin list endpoint
    if (url.pathname === "/api/applications" && req.method === "GET") return await handleAdminList(req, res, url);
    if (url.pathname === "/api/enquiries" && req.method === "GET") return await handleAdminList(req, res, url);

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

server.listen(PORT, HOST, async () => {
  const address = typeof PORT === "number" ? `${HOST}:${PORT}` : PORT;
  console.log(`Avenore Fund running on ${address}`);
  console.log(`Data directory: ${path.resolve(DATA_DIR)}`);
  console.log(ADMIN_TOKEN ? "Admin API: enabled" : "Admin API: disabled (set ADMIN_TOKEN to enable)");

  // Fail loudly on hosts whose disk is wiped between deploys — silent data
  // loss is the worst possible failure for an application form.
  if (process.env.VERCEL) {
    console.warn(
      "[avenore] WARNING: running on Vercel. The filesystem is read-only except /tmp, " +
      "which is wiped per request. Applications would be lost. " +
      "Use a host with a persistent disk (Render, Railway, Fly, Hostinger, a VPS)."
    );
  }
  // `node -e` style sanity checks aside, this must never take the process down.
  try {
    await withTimeout(fsp.mkdir(DATA_DIR, { recursive: true }), 5000, "mkdir");
    const probe = path.join(DATA_DIR, `.write-test-${process.pid}`);
    await withTimeout(fsp.writeFile(probe, "ok"), 5000, "write");
    await withTimeout(fsp.rm(probe, { force: true }), 5000, "cleanup");
    console.log("Data directory is writable: applications will be stored there.");
    if (DATA_DIR.startsWith("/tmp")) {
      console.warn("[avenore] WARNING: DATA_DIR is under /tmp — data will not survive a restart.");
    }
  } catch (err) {
    console.error(`[avenore] WARNING: data directory is NOT writable (${err.message}).`);
    console.error("[avenore] Applications will not be saved. Fix DATA_DIR or mount a persistent disk.");
  }
});

/* Browsers keep the session; a deploy should not drop live requests. */
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    console.log(`[avenore] ${signal} received, closing.`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 8000).unref();
  });
}

module.exports = server;
