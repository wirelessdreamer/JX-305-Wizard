import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageJson = JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8"));
const releaseParent = join(repoRoot, "release");
const releaseRoot = join(releaseParent, "jx-305-wizard");
const zipPath = join(releaseParent, `jx-305-wizard-${packageJson.version}.zip`);

rmSync(releaseRoot, { force: true, recursive: true });
rmSync(zipPath, { force: true });
mkdirSync(releaseParent, { recursive: true });

run(npmCommand(), ["run", "build"]);
run(npmCommand(), ["run", "build:server"]);

copyDirectory(join(repoRoot, "dist"), join(releaseRoot, "dist"));
copyDirectory(join(repoRoot, "server", "data"), join(releaseRoot, "server", "data"));
copyDirectory(join(repoRoot, "docs"), join(releaseRoot, "docs"));
copyDirectory(join(repoRoot, "prototypes"), join(releaseRoot, "prototypes"));
copyFileIfPresent("README.md");
copyFileIfPresent("LICENSE");

writeFileSync(join(releaseRoot, "package.json"), JSON.stringify(makeRuntimePackage(packageJson), null, 2) + "\n");
writeFileSync(
  join(releaseRoot, "README-DISTRIBUTION.md"),
  `# JX-305 Wizard ${packageJson.version}

## Run

Windows:

\`\`\`powershell
.\\start.ps1
\`\`\`

or:

\`\`\`cmd
start.bat
\`\`\`

Cross-platform:

\`\`\`bash
npm start
\`\`\`

Open http://localhost:3050 after the server starts.

## Notes

- Requires Node.js 24 or newer because the app uses Node's built-in SQLite module.
- The runtime database is created in \`data/jx305-wizard.sqlite\` inside this folder.
- MIDI is still mock-safe in this build; destructive writes are disabled.
- Optional AI search uses \`OPENAI_API_KEY\` if present.
`
);
writeFileSync(
  join(releaseRoot, "start.bat"),
  `@echo off\r\nsetlocal\r\ncd /d "%~dp0"\r\nif "%PORT%"=="" set PORT=3050\r\necho Starting JX-305 Wizard on http://localhost:%PORT%\r\nnode server\\index.js\r\n`
);
writeFileSync(
  join(releaseRoot, "start.ps1"),
  `$ErrorActionPreference = "Stop"\r\nSet-Location $PSScriptRoot\r\nif (-not $env:PORT) { $env:PORT = "3050" }\r\nWrite-Host "Starting JX-305 Wizard on http://localhost:$env:PORT"\r\nnode .\\server\\index.js\r\n`
);

run(npmCommand(), ["install", "--omit=dev", "--ignore-scripts"], { cwd: releaseRoot });
run("powershell", [
  "-NoProfile",
  "-Command",
  `Compress-Archive -Path ${quotePowerShellPath(releaseRoot)} -DestinationPath ${quotePowerShellPath(zipPath)} -Force`
]);

console.log(`Distributable folder: ${releaseRoot}`);
console.log(`Distributable zip: ${zipPath}`);

function makeRuntimePackage(rootPackage) {
  const runtimeDeps = ["cors", "express", "openai", "zod"];
  return {
    name: "jx-305-wizard-distribution",
    version: rootPackage.version,
    private: true,
    type: "module",
    main: "server/index.js",
    scripts: {
      start: "node server/index.js"
    },
    dependencies: Object.fromEntries(runtimeDeps.map((name) => [name, rootPackage.dependencies[name]])),
    engines: {
      node: ">=24.0.0"
    }
  };
}

function copyDirectory(from, to) {
  if (!existsSync(from)) {
    throw new Error(`Missing required path: ${from}`);
  }
  cpSync(from, to, { recursive: true });
}

function copyFileIfPresent(fileName) {
  const from = join(repoRoot, fileName);
  if (existsSync(from)) {
    cpSync(from, join(releaseRoot, fileName));
  }
}

function npmCommand() {
  return process.platform === "win32" ? "npm.cmd" : "npm";
}

function run(command, args, options = {}) {
  execFileSync(command, args, {
    cwd: options.cwd ?? repoRoot,
    shell: process.platform === "win32",
    stdio: "inherit"
  });
}

function quotePowerShellPath(path) {
  return `'${path.replaceAll("'", "''")}'`;
}
