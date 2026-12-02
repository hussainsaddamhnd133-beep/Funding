#!/usr/bin/env node
/**
 * Print stored applications from the command line.
 *
 *   npm run applications
 *   npm run applications -- --json
 *   npm run applications -- --track proof
 */
"use strict";

const fs = require("fs");
const path = require("path");

const file = path.join(__dirname, "..", "data", "applications.json");
const args = process.argv.slice(2);
const asJson = args.includes("--json");
const trackIndex = args.indexOf("--track");
const track = trackIndex > -1 ? args[trackIndex + 1] : null;

if (!fs.existsSync(file)) {
  console.log("No applications yet. Start the server and submit the form first.");
  process.exit(0);
}

let records = [];
try {
  records = JSON.parse(fs.readFileSync(file, "utf8"));
} catch (err) {
  console.error("Could not parse applications.json:", err.message);
  process.exit(1);
}

if (track) records = records.filter((r) => r.track === track);

if (asJson) {
  console.log(JSON.stringify(records, null, 2));
  process.exit(0);
}

console.log(`\n${records.length} application${records.length === 1 ? "" : "s"}${track ? ` in "${track}"` : ""}\n`);
records.forEach((r, i) => {
  console.log(`${i + 1}. ${r.reference || "(no ref)"}  ${r.track_label || r.track}  —  ${r.project}`);
  console.log(`   ${r.name} <${r.email}> · ${r.country} · ${r.organisation || "independent"}`);
  console.log(`   Request: ${r.amount || "n/a"} · Served: ${r.reach} · Status: ${r.status}`);
  console.log(`   ${new Date(r.submitted_at).toLocaleString()}\n`);
});
