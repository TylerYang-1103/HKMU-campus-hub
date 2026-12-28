import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifestPath = path.join(rootDir, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const version = String(manifest.version || "0.0.0").trim();

const runtimeFiles = [
  "manifest.json",
  "background.js",
  "dashboard.html",
  "dashboard.css",
  "dashboard.js",
  "theme-init.js",
  "assignments.js",
  "attendance-progress.js",
  "i18n.js",
  "schedule.js",
  "time.js",
  "ps-schedule.js",
  "ps-schedule-reader.js",
  "_locales/en/messages.json",
  "_locales/zh_CN/messages.json",
  "_locales/zh_TW/messages.json",
  "icons/icon-16.png",
  "icons/icon-32.png",
  "icons/icon-48.png",
  "icons/icon-128.png",
  "icons/logo-ole.png",
  "icons/logo-outlook.png"
];

for (const relPath of runtimeFiles) {
  const fullPath = path.join(rootDir, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`Missing required runtime file: ${relPath}`);
  }
}

const releaseDir = path.join(rootDir, "release");
fs.mkdirSync(releaseDir, { recursive: true });
const outZip = path.join(releaseDir, `campus-hub-v${version}.zip`);
if (fs.existsSync(outZip)) {
  fs.unlinkSync(outZip);
}

const psQuote = (s) => `'${s.replace(/'/g, "''")}'`;
const entriesScript = runtimeFiles
  .map((relPath) => {
    const src = path.join(rootDir, relPath);
    return `[System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, ${psQuote(src)}, ${psQuote(relPath)}, [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null`;
  })
  .join("\n");

const psCommand = [
  "$ErrorActionPreference = 'Stop'",
  "Add-Type -AssemblyName System.IO.Compression",
  "Add-Type -AssemblyName System.IO.Compression.FileSystem",
  `$zip = [System.IO.Compression.ZipFile]::Open(${psQuote(outZip)}, [System.IO.Compression.ZipArchiveMode]::Create)`,
  "try {",
  entriesScript,
  "} finally {",
  "  $zip.Dispose()",
  "}"
].join("\n");

execFileSync("powershell", ["-NoProfile", "-Command", psCommand], { stdio: "inherit" });

const stat = fs.statSync(outZip);
console.log(`Packaged ${runtimeFiles.length} runtime files -> ${path.relative(rootDir, outZip)} (${stat.size} bytes)`);
for (const relPath of runtimeFiles) {
  console.log(`  - ${relPath}`);
}
