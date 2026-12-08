/**
 * Avenore Fund — Google Apps Script backend (no VPS, no server to run).
 *
 * Applications land in a Google Sheet inside your Drive, get a sequential
 * reference (AVN-YYYY-NNNN), and can be looked up by the applicant at /track.
 *
 * Deploy: Extensions → Apps Script → paste this file → Deploy → New deployment
 * → type "Web app" → Execute as "Me" → Who has access "Anyone" → copy the URL.
 *
 * Then set that URL in public/assets/js/config.js as API_BASE.
 *
 * Script properties (Project Settings → Script properties):
 *   SHEET_ID   optional — reuse an existing spreadsheet; otherwise one is made
 *   ADMIN_TOKEN  set this to enable the admin listing
 */

/* Bump this whenever a route is added or changed. The site calls
   ?path=health on a failed submission and checks this number, so somebody
   running an older deployment gets told to deploy a new version instead of
   just seeing "Unknown path". */
var API_VERSION = "3";

var SHEET_NAME = "Applications";
var ENQUIRY_SHEET_NAME = "Enquiries";

var TRACKS = {
  discovery: "Discovery",
  proof: "Proof",
  scale: "Scale",
  fellowship: "Fellowship"
};

var STAGES = [
  { key: "received", label: "Application received" },
  { key: "screening", label: "Eligibility screening" },
  { key: "review", label: "Under review" },
  { key: "interview", label: "Interview stage" },
  { key: "diligence", label: "Due diligence" },
  { key: "panel", label: "Panel decision" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Not successful" }
];

var COLUMNS = [
  "reference", "submitted_at", "status", "track", "name", "email", "phone",
  "country", "organisation", "role", "website", "project", "summary",
  "amount", "stage", "reach", "problem", "solution", "evidence",
  "use_of_funds", "consent_accuracy", "consent_privacy", "consent_updates",
  "decision_note", "updated_at", "history",
  // Internal bookkeeping: keeps arrival order for the team without leaking it
  // to applicants (the public reference is random).
  "order"
];

var ENQUIRY_COLUMNS = [
  "reference", "submitted_at", "kind", "name", "organisation", "email",
  "interest", "message", "source", "status", "updated_at", "order"
];

/* ---------------------------------------------------------------- helpers */

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function props_() {
  return PropertiesService.getScriptProperties();
}

function book_() {
  var id = props_().getProperty("SHEET_ID");
  var book;
  if (id) {
    book = SpreadsheetApp.openById(id);
  } else {
    book = SpreadsheetApp.create("Avenore Fund — Applications");
    props_().setProperty("SHEET_ID", book.getId());
  }
  return book;
}

/* Every table lives in the same spreadsheet, created on first write. */
function tab_(name, columns) {
  var book = book_();
  var sheet = book.getSheetByName(name);
  if (!sheet) {
    sheet = book.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(columns);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, columns.length).setFontWeight("bold");
  }
  return sheet;
}

function sheet_() {
  return tab_(SHEET_NAME, COLUMNS);
}

function enquirySheet_() {
  return tab_(ENQUIRY_SHEET_NAME, ENQUIRY_COLUMNS);
}

function rows_(sheet) {
  return rowsIn_(sheet, COLUMNS);
}

function rowsIn_(sheet, columns) {
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var values = sheet.getRange(2, 1, last - 1, columns.length).getValues();
  return values.map(function (row) {
    var obj = {};
    columns.forEach(function (key, i) { obj[key] = row[i]; });
    if (obj.history) {
      try { obj.history = JSON.parse(obj.history); } catch (e) { obj.history = []; }
    } else {
      obj.history = [];
    }
    return obj;
  });
}

function writeRow_(sheet, index, record) {
  var row = COLUMNS.map(function (key) {
    var v = record[key];
    if (key === "history") return JSON.stringify(v || []);
    return v == null ? "" : v;
  });
  sheet.getRange(index + 2, 1, 1, COLUMNS.length).setValues([row]);
}

/* Public reference: REF-XXXX-XXXX, random.
   Not sequential on purpose — a numbered reference would tell every applicant
   how many others applied, in what order, and in which year. The alphabet
   drops 0/O/1/I/L so it survives being read out loud or retyped from a phone
   call. 31^8 (~8.5e11) combinations, and every code is checked against the
   references already issued, so two applicants can never share one. */
var REF_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
var REF_LENGTH = 8;

function randomBlock_(length) {
  var out = "";
  for (var i = 0; i < length; i += 1) {
    // 248 is the largest multiple of 31 below 256, so the modulo stays unbiased.
    var b = Math.floor(Math.random() * 248);
    out += REF_ALPHABET.charAt(b % REF_ALPHABET.length);
  }
  return out;
}

function newReference_(taken) {
  var used = {};
  (taken || []).forEach(function (r) {
    var ref = String(r && r.reference ? r.reference : r).toUpperCase();
    if (ref) used[ref] = true;
  });
  for (var attempt = 0; attempt < 50; attempt += 1) {
    var code = "REF-" + randomBlock_(4) + "-" + randomBlock_(4);
    if (!used[code]) return code;
  }
  // Astronomically unlikely; a longer code keeps the guarantee absolute.
  return "REF-" + randomBlock_(6) + "-" + randomBlock_(6);
}

/* Old AVN-YYYY-NNNN records still resolve; only new ones use the random form. */
function nextReference_(rows) {
  return newReference_(rows);
}

function clean_(v, max) {
  var s = String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  return s.slice(0, max || 4000);
}

function cleanMultiline_(v, max) {
  var s = String(v == null ? "" : v).replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").trim();
  return s.slice(0, max || 4000);
}

function today_() {
  return new Date().toISOString();
}

/* ---------------------------------------------------------------- routes */

function doGet(e) {
  var path = (e && e.parameter && e.parameter.path) || "";
  var p = (e && e.parameter) || {};

  try {
    if (path === "health") {
      return json_({
        ok: true,
        service: "avenore.fund (apps script)",
        version: API_VERSION,
        routes: ["apply", "enquiry", "track", "admin", "status"],
        time: today_()
      });
    }

    if (path === "track") {
      return track_(p.ref, p.contact);
    }

    if (path === "admin") {
      return admin_(p);
    }

    return json_({ ok: true, service: "avenore.fund (apps script)" });
  } catch (err) {
    return json_({ error: String(err && err.message ? err.message : err) });
  }
}

function doPost(e) {
  var p = {};
  try {
    p = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  } catch (err) {
    return json_({ error: "Invalid JSON body" });
  }

  var path = clean_(p.path, 40);
  try {
    /* Accept the old page routes as well, so a cached page from before the
       route table existed still submits successfully. */
    if (path === "apply" || path === "applications" || path === "application") return apply_(p);
    if (path === "enquiry" || path === "enquiries") return enquiry_(p);
    if (path === "status" || path === "admin/status") return status_(p);
    return json_({
      error: "Unknown path: " + path,
      version: API_VERSION,
      routes: ["apply", "enquiry", "track", "admin", "status"]
    });
  } catch (err) {
    return json_({ error: String(err && err.message ? err.message : err) });
  }
}

/* ---------------------------------------------------------------- apply */

function apply_(p) {
  var body = p.data || p;
  var track = clean_(body.track, 40).toLowerCase();
  if (!TRACKS[track]) return json_({ error: "Choose a funding track.", fields: ["track"] });

  var email = clean_(body.email, 200);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json_({ error: "Enter a valid email.", fields: ["email"] });

  var phone = clean_(body.phone, 40);
  if (!/^[+]?[0-9][0-9\s().-]{6,}$/.test(phone)) {
    return json_({ error: "A phone number is required.", fields: ["phone"] });
  }

  var sheet = sheet_();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000); // two submissions at once must not share a reference
  try {
    var existing = rows_(sheet);
    var reference = nextReference_(existing);
    var record = {
      reference: reference,
      submitted_at: today_(),
      status: "received",
      track: TRACKS[track],
      name: clean_(body.name, 120),
      email: email,
      phone: phone,
      country: clean_(body.country, 80),
      organisation: clean_(body.organisation, 160),
      role: clean_(body.role, 120),
      website: clean_(body.website, 300),
      project: clean_(body.project, 160),
      summary: clean_(body.summary, 200),
      amount: clean_(body.amount, 60),
      stage: clean_(body.stage, 80),
      reach: clean_(body.reach, 20),
      problem: clean_(body.problem, 5000),
      solution: clean_(body.solution, 5000),
      evidence: clean_(body.evidence, 600),
      use_of_funds: clean_(body.use_of_funds, 5000),
      consent_accuracy: body.consent_accuracy === true,
      consent_privacy: body.consent_privacy === true,
      consent_updates: body.consent_updates === true,
      decision_note: "",
      updated_at: today_(),
      history: [{ status: "received", at: today_(), note: "", by: "system" }],
      order: existing.length + 1 // internal: arrival order, never published
    };
    sheet.appendRow(COLUMNS.map(function (key) {
      var v = record[key];
      return key === "history" ? JSON.stringify(v) : (v == null ? "" : v);
    }));
    return json_({ ok: true, reference: reference, received_at: record.submitted_at });
  } finally {
    lock.releaseLock();
  }
}

/* ---------------------------------------------------------------- enquiry */

/* Funder / partner enquiries from /funders. They land in their own tab so they
   never mix with funding applications, with the same random reference format. */
function enquiry_(p) {
  var body = p.data || p;

  /* Honeypot: real browsers leave this hidden field empty. */
  if (clean_(body.website_hp, 200)) return json_({ ok: true });

  var email = clean_(body.email, 200);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json_({ error: "Enter a valid work email.", fields: ["email"] });
  if (clean_(body.name, 120).length < 2) return json_({ error: "Please enter your name.", fields: ["name"] });
  if (clean_(body.organisation, 160).length < 2) return json_({ error: "Please enter your organisation.", fields: ["organisation"] });
  if (cleanMultiline_(body.message, 4000).length < 20) {
    return json_({ error: "A sentence or two is plenty (20 characters minimum).", fields: ["message"] });
  }

  var sheet = enquirySheet_();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var existing = rowsIn_(sheet, ENQUIRY_COLUMNS);
    var reference = newReference_(existing);

    var record = {
      reference: reference,
      submitted_at: today_(),
      kind: clean_(body.kind, 40) || "funding-partner",
      name: clean_(body.name, 120),
      organisation: clean_(body.organisation, 160),
      email: email,
      interest: clean_(body.interest, 60),
      message: cleanMultiline_(body.message, 4000),
      source: clean_(body.source, 40) || "web",
      status: "new",
      updated_at: today_(),
      order: existing.length + 1 // internal: arrival order, never published
    };
    sheet.appendRow(ENQUIRY_COLUMNS.map(function (key) {
      var v = record[key];
      return v == null ? "" : v;
    }));
    return json_({ ok: true, reference: reference, received_at: record.submitted_at });
  } finally {
    lock.releaseLock();
  }
}

/* ---------------------------------------------------------------- track */

function publicView_(record) {
  var status = clean_(record.status, 40).toLowerCase() || "received";
  var index = 0;
  STAGES.forEach(function (s, i) { if (s.key === status) index = i; });
  return {
    reference: record.reference,
    name: record.name,
    project: record.project,
    track: record.track,
    track_label: record.track,
    submitted_at: record.submitted_at,
    status: status,
    stage_index: index,
    stages: STAGES,
    history: record.history || [],
    decision_note: record.decision_note || "",
    updated_at: record.updated_at || record.submitted_at
  };
}

function track_(ref, contact) {
  ref = clean_(ref, 40).toUpperCase();
  contact = clean_(contact, 200).toLowerCase();
  if (!ref || !contact) {
    return json_({ error: "Provide both a reference and the email or phone used to apply." });
  }

  var sheet = sheet_();
  var found = rows_(sheet).filter(function (r) {
    if (String(r.reference || "").toUpperCase() !== ref) return false;
    var email = String(r.email || "").toLowerCase();
    var phoneDigits = String(r.phone || "").replace(/[^0-9]/g, "");
    var given = contact.replace(/[^0-9]/g, "");
    return email === contact || (given.length >= 6 && phoneDigits === given);
  })[0];

  if (!found) return json_({ error: "No application matched that reference and contact details." });
  return json_({ ok: true, application: publicView_(found) });
}

/* ---------------------------------------------------------------- admin */

function admin_(p) {
  var expected = props_().getProperty("ADMIN_TOKEN") || "";
  if (!expected) return json_({ error: "Admin is disabled. Set ADMIN_TOKEN in Script properties." });
  if (clean_(p.token, 200) !== expected) return json_({ error: "Unauthorised" });

  var sheet = sheet_();
  var all = rows_(sheet).reverse();
  var q = clean_(p.q, 120).toLowerCase();
  var status = clean_(p.status, 40).toLowerCase();

  var counts = {};
  rows_(sheet).forEach(function (r) {
    var s = clean_(r.status, 40).toLowerCase() || "received";
    counts[s] = (counts[s] || 0) + 1;
  });

  var filtered = all.filter(function (r) {
    if (status && clean_(r.status, 40).toLowerCase() !== status) return false;
    if (!q) return true;
    return [r.reference, r.name, r.email, r.phone, r.project, r.country, r.organisation]
      .join(" ").toLowerCase().indexOf(q) !== -1;
  });

  return json_({ ok: true, total: all.length, shown: filtered.length, stages: STAGES, counts: counts, data: filtered });
}

/* ---------------------------------------------------------------- status */

function status_(p) {
  var expected = props_().getProperty("ADMIN_TOKEN") || "";
  if (!expected) return json_({ error: "Admin is disabled. Set ADMIN_TOKEN in Script properties." });
  if (clean_(p.token, 200) !== expected) return json_({ error: "Unauthorised" });

  var ref = clean_(p.ref, 40).toUpperCase();
  var next = clean_(p.status, 40).toLowerCase();
  var keys = STAGES.map(function (s) { return s.key; });
  if (keys.indexOf(next) === -1) return json_({ error: "Unknown status", allowed: keys });

  var sheet = sheet_();
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var all = rows_(sheet);
    var index = -1;
    all.forEach(function (r, i) { if (String(r.reference || "").toUpperCase() === ref) index = i; });
    if (index === -1) return json_({ error: "Application not found" });

    var record = all[index];
    var note = clean_(p.note, 1200);
    record.status = next;
    record.updated_at = today_();
    if (p.note !== undefined) record.decision_note = note;
    record.history = (record.history || []).concat([{ status: next, at: record.updated_at, note: note, by: "admin" }]);
    writeRow_(sheet, index, record);
    return json_({ ok: true, application: publicView_(record) });
  } finally {
    lock.releaseLock();
  }
}
