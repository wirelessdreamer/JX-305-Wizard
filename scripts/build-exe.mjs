import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const releaseDir = join(repoRoot, "release");
const seaDir = join(releaseDir, "sea");
const packageJson = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
const bundlePath = join(seaDir, "jx305-sea-main.cjs");
const seaConfigPath = join(seaDir, "sea-config.json");
const seaBlobPath = join(seaDir, "jx305-sea.blob");
const exePath = join(releaseDir, "JX-305-Wizard.exe");

rmSync(seaDir, { force: true, recursive: true });
rmSync(exePath, { force: true });
mkdirSync(seaDir, { recursive: true });

run(npmCommand(), ["run", "build"]);
run(npxCommand(), [
  "esbuild",
  "server/index.ts",
  "--bundle",
  "--platform=node",
  "--target=node24",
  "--format=cjs",
  "--outfile=" + bundlePath,
  "--external:node:*",
  "--log-level=warning"
]);

const assets = {
  "server/data/preset-patches.json": join(repoRoot, "server", "data", "preset-patches.json")
};
for (const filePath of walk(join(repoRoot, "dist"))) {
  const key = normalizePath(relative(repoRoot, filePath));
  assets[key] = filePath;
}

writeFileSync(
  seaConfigPath,
  JSON.stringify(
    {
      main: bundlePath,
      output: seaBlobPath,
      disableExperimentalSEAWarning: true,
      useCodeCache: false,
      assets
    },
    null,
    2
  ) + "\n"
);

run(process.execPath, ["--experimental-sea-config", seaConfigPath]);
copyFileSync(process.execPath, exePath);
injectBlob(exePath, seaBlobPath);
writeFileSync(
  join(releaseDir, "README-EXE.txt"),
  `JX-305 Wizard ${packageJson.version}

Run JX-305-Wizard.exe, then open http://localhost:3050.

No Node.js installation is required on the target computer.

The app creates its runtime database next to the exe in:
  data\\jx305-wizard.sqlite

Optional:
  set PORT=3060
  JX-305-Wizard.exe

MIDI is still mock-safe in this build; destructive writes are disabled.
`
);

console.log(`Standalone exe: ${exePath}`);

function injectBlob(targetExe, blobPath) {
  const args = [
    "postject",
    targetExe,
    "NODE_SEA_BLOB",
    blobPath,
    "--sentinel-fuse",
    "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2",
    "--overwrite"
  ];
  run(npxCommand(), args);
}

function walk(root) {
  const files = [];
  for (const entry of readdirSync(root)) {
    const path = join(root, entry);
    if (statSync(path).isDirectory()) {
      files.push(...walk(path));
    } else {
      files.push(path);
    }
  }
  return files;
}

function normalizePath(path) {
  return path.replaceAll("\\", "/");
}

function npmCommand() {
  return process.platform === "win32" ? "npm.cmd" : "npm";
}

function npxCommand() {
  return process.platform === "win32" ? "npx.cmd" : "npx";
}

function run(command, args) {
  execFileSync(command, args, {
    cwd: repoRoot,
    shell: process.platform === "win32" && /\.(cmd|bat)$/i.test(command),
    stdio: "inherit"
  });
}
