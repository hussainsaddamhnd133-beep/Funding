#!/usr/bin/env node
/**
 * Back up, restore and export Avenore applications — no database, no cloud.
 *
 *   node scripts/backup.js backup                  -> data/backups/avenore-<stamp>.json
 *   node scripts/backup.js backup --to ~/Dropbox   -> writes there instead
 *   node scripts/backup.js list                    -> show existing backups
 *   node scripts/backup.js export                  -> applications.csv in the cwd
 *   node scripts/backup.js export --enquiries      -> enquiries.csv
 *   node scripts/backup.js restore <file> --yes    -> replace data/ from a backup
 *
 * Restores always keep a safety copy of the current data first.
 */
"use strict";

const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const dataDir = process.env.DATA_DIR || path.join(root, "data");
const backupDir = path.join(dataDir, "backups");
const FILES = ["applications.json", "enquiries.json"];

const args = process.argv.slice(2);
const command = args[0] || "help";
const flag = (name) => {
  const i = args.indexOf(name);
  return i > -1 ? args[i + 1] : null;
};
const has = (name) => args.includes(name);

function stamp() {
  return new Date().toISOString().replace(/:/g, "-").replace(/\..+$/, "");
}

function readJson(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function snapshot() {
  return {
    exported_at: new Date().toISOString(),
    source: path.resolve(dataDir),
    counts: Object.fromEntries(FILES.map((f) => [f, readJson(path.join(dataDir, f)).length])),
    data: Object.fromEntries(FILES.map((f) => [f, readJson(path.join(dataDir, f))]))
  };
}

function doBackup() {
  const payload = snapshot();
  const dir = flag("--to") || backupDir;
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "avenore-" + stamp() + ".json");
  fs.writeFileSync(file, JSON.stringify(payload, null, 2) + "\n", "utf8");
  const { "applications.json": apps, "enquiries.json": enqs } = payload.counts;
  console.log("\nBackup written:\n  " + file + "\n  " + apps + " application(s), " + enqs + " enquiry(s)\n");
}

function doList() {
  if (!fs.existsSync(backupDir)) {
    console.log("\nNo backups yet. Run: node scripts/backup.js backup\n");
    return;
  }
  const files = fs.readdirSync(backupDir).filter((f) => f.endsWith(".json")).sort().reverse();
  if (!files.length) {
    console.log("\nNo backups yet. Run: node scripts/backup.js backup\n");
    return;
  }
  console.log("\n" + files.length + " backup(s) in " + backupDir + "\n");
  for (const f of files) {
    const full = path.join(backupDir, f);
    const size = (fs.statSync(full).size / 1024).toFixed(1);
    let counts = "";
    try {
      const parsed = JSON.parse(fs.readFileSync(full, "utf8"));
      counts = " · " + (parsed.counts ? parsed.counts["applications.json"] : "?") + " applications · " +
        (parsed.counts ? parsed.counts["enquiries.json"] : "?") + " enquiries";
    } catch {
      counts = " · unreadable";
    }
    console.log("  " + f + "  (" + size + " KB)" + counts);
  }
  console.log("\nRestore with: node scripts/backup.js restore <file> --yes\n");
}

function csvCell(value) {
  const v = value == null ? "" : String(value);
  return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

function doExport() {
  const enquiries = has("--enquiries");
  const rows = readJson(path.join(dataDir, enquiries ? "enquiries.json" : "applications.json"));
  const columns = enquiries
    ? ["reference", "submitted_at", "kind", "name", "organisation", "email", "interest", "message"]
    : [
        "reference", "submitted_at", "status", "track_label", "name", "email", "phone",
        "country", "organisation", "role", "website", "project", "summary", "amount",
        "stage", "reach", "problem", "solution", "evidence", "use_of_funds", "decision_note"
      ];
  const lines = [columns.join(",")];
  for (const row of rows) lines.push(columns.map((c) => csvCell(row[c])).join(","));
  const out = path.join(flag("--to") || process.cwd(), enquiries ? "enquiries.csv" : "applications.csv");
  fs.writeFileSync(out, "\uFEFF" + lines.join("\n") + "\n", "utf8");
  console.log("\n" + rows.length + " row(s) exported:\n  " + out + "\n");
}

function doRestore() {
  const file = args[1] && !args[1].startsWith("--") ? args[1] : null;
  if (!file || !fs.existsSync(file)) {
    console.error("\nUsage: node scripts/backup.js restore <backup.json> --yes\n");
    process.exit(1);
  }
  if (!has("--yes")) {
    console.error("\nThis overwrites data/applications.json and data/enquiries.json.");
    console.error("Re-run with --yes once you are sure.\n");
    process.exit(1);
  }

  const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  const data = parsed.data || parsed;
  if (!data || typeof data !== "object") {
    console.error("\nThat file does not look like an Avenore backup.\n");
    process.exit(1);
  }

  // Safety copy first, always.
  fs.mkdirSync(backupDir, { recursive: true });
  const safety = path.join(backupDir, "pre-restore-" + stamp() + ".json");
  fs.writeFileSync(safety, JSON.stringify(snapshot(), null, 2) + "\n", "utf8");

  fs.mkdirSync(dataDir, { recursive: true });
  let restored = 0;
  for (const name of FILES) {
    const rows = data[name];
    if (!Array.isArray(rows)) continue;
    fs.writeFileSync(path.join(dataDir, name), JSON.stringify(rows, null, 2) + "\n", "utf8");
    restored += rows.length;
    console.log("  " + name + ": " + rows.length + " record(s)");
  }

  console.log("\nRestored " + restored + " record(s) from " + file);
  console.log("Previous data saved to:\n  " + safety + "\n");
}

switch (command) {
  case "backup":
    doBackup();
    break;
  case "list":
    doList();
    break;
  case "export":
    doExport();
    break;
  case "restore":
    doRestore();
    break;
  default:
    console.log([
      "",
      "Avenore data tools — plain JSON files, no external service.",
      "",
      "  node scripts/backup.js backup                 save a snapshot to data/backups/",
      "  node scripts/backup.js backup --to <dir>      save it somewhere else (Dropbox, USB...)",
      "  node scripts/backup.js list                   list snapshots",
      "  node scripts/backup.js export                 applications.csv",
      "  node scripts/backup.js export --enquiries     enquiries.csv",
      "  node scripts/backup.js restore <file> --yes   restore a snapshot",
      "",
      "Data lives in: " + path.resolve(dataDir),
      ""
    ].join("\n"));
}
