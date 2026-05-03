import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { getAsset, getAssetKeys, isSea } from "node:sea";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";
import { z } from "zod";
import { searchPatchesWithAi } from "./ai.js";
import { openAppDatabase } from "./db.js";
import { createMidiAdapter } from "./midi.js";
import type { PatchQuery } from "../shared/types.js";

const app = express();
const port = Number(process.env.PORT ?? 3050);
const databasePath =
  process.env.JX305_DB_PATH ?? (isSea() ? join(dirname(process.execPath), "data", "jx305-wizard.sqlite") : undefined);
const database = openAppDatabase(databasePath);
const midi = createMidiAdapter();
const staticDir = isSea()
  ? ""
  : resolve(process.env.JX305_STATIC_DIR ?? join(dirname(fileURLToPath(import.meta.url)), "..", "dist"));

app.use(cors());
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", (_request, response) => {
  response.json({
    ok: true,
    instrument: "Roland JX-305",
    database: "ready",
    midi: midi.status()
  });
});

app.get("/api/patches", (request, response) => {
  const query: PatchQuery = {
    query: stringQuery(request.query.query),
    bank: stringQuery(request.query.bank),
    source: sourceQuery(request.query.source),
    favoritesOnly: request.query.favoritesOnly === "true",
    tags: Array.isArray(request.query.tags)
      ? request.query.tags.map(String)
      : stringQuery(request.query.tags)
        ? String(request.query.tags).split(",").filter(Boolean)
        : undefined
  };
  response.json(database.listPatches(query));
});

app.get("/api/patches/:id", (request, response) => {
  const patch = database.getPatch(request.params.id);
  if (!patch) return response.status(404).json({ error: "Patch not found" });
  response.json(patch);
});

app.patch("/api/patches/:id", (request, response) => {
  const body = patchUpdateSchema.parse(request.body);
  let patch = database.getPatch(request.params.id);
  if (!patch) return response.status(404).json({ error: "Patch not found" });
  if (typeof body.favorite === "boolean") patch = database.setPatchFavorite(request.params.id, body.favorite);
  if (typeof body.notes === "string") patch = database.updatePatchNotes(request.params.id, body.notes);
  if (body.tags) patch = database.updatePatchTags(request.params.id, body.tags);
  response.json(patch);
});

app.post("/api/midi/connect", (_request, response) => {
  response.json(midi.connect());
});

app.get("/api/midi/status", (_request, response) => {
  response.json({ ...midi.status(), lastEvent: database.getLastMidiEvent() ?? midi.status().lastEvent });
});

app.post("/api/midi/panic", async (_request, response) => {
  const status = await midi.panic();
  database.logMidiEvent(status.lastEvent ?? "MIDI panic requested.");
  response.json(status);
});

app.post("/api/patches/:id/select", async (request, response) => {
  const patch = database.getPatch(request.params.id);
  if (!patch) return response.status(404).json({ error: "Patch not found" });
  const result = await midi.selectPatch(patch);
  database.logMidiEvent(result.status.lastEvent ?? `Selected ${patch.name}`);
  response.json(result);
});

app.get("/api/patches/:id/audition", (request, response) => {
  const patch = database.getPatch(request.params.id);
  if (!patch) return response.status(404).json({ error: "Patch not found" });
  response.json(database.getAuditionAsset(patch.id));
});

app.post("/api/patches/:id/audition", async (request, response) => {
  const patch = database.getPatch(request.params.id);
  if (!patch) return response.status(404).json({ error: "Patch not found" });
  const asset = database.getAuditionAsset(patch.id);

  if (midi.status().connected) {
    const result = await midi.auditionPatch(patch);
    database.logMidiEvent(result.status.lastEvent ?? `Auditioned ${patch.name}`);
    return response.json({
      mode: "hardware",
      patch,
      asset,
      message: `Queued real-hardware audition phrase for ${patch.name}.`,
      midi: result
    });
  }

  if (asset?.uri) {
    return response.json({
      mode: "library",
      patch,
      asset,
      message: `Playing captured library preview for ${patch.name}.`
    });
  }

  response.json({
    mode: "missing",
    patch,
    asset,
    message: "No hardware connection and no captured preview yet. The audition placeholder is ready for regression capture."
  });
});

app.post("/api/ai/search", async (request, response) => {
  const body = aiSearchSchema.parse(request.body);
  const patches = database.listPatches({ source: "preset", query: body.query }).patches;
  const fallback = patches.length ? patches : database.listPatches({ source: "preset" }).patches;
  response.json(await searchPatchesWithAi(body.query, fallback));
});

if (isSea()) {
  const assetKeys = new Set(getAssetKeys());
  app.get(/^(?!\/api).*/, (request, response) => {
    const requestPath = request.path === "/" ? "/index.html" : request.path;
    const assetKey = `dist${requestPath}`;
    if (assetKeys.has(assetKey)) {
      response.type(contentTypeForPath(requestPath)).send(Buffer.from(getAsset(assetKey)));
      return;
    }
    response.type("html").send(getAsset("dist/index.html", "utf8"));
  });
} else if (existsSync(join(staticDir, "index.html"))) {
  app.use(express.static(staticDir));
  app.get(/^(?!\/api).*/, (_request, response) => {
    response.sendFile(join(staticDir, "index.html"));
  });
}

app.listen(port, () => {
  console.log(`JX-305 Wizard listening on http://localhost:${port}`);
});

const patchUpdateSchema = z.object({
  favorite: z.boolean().optional(),
  notes: z.string().max(4000).optional(),
  tags: z.array(z.string().min(1).max(40)).max(32).optional()
});

const aiSearchSchema = z.object({
  query: z.string().min(1).max(500)
});

function stringQuery(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function sourceQuery(value: unknown): PatchQuery["source"] {
  return value === "preset" || value === "user" || value === "card" || value === "all" ? value : "all";
}

function contentTypeForPath(pathname: string): string {
  if (pathname.endsWith(".html")) return "html";
  if (pathname.endsWith(".js")) return "text/javascript";
  if (pathname.endsWith(".css")) return "text/css";
  if (pathname.endsWith(".json")) return "json";
  if (pathname.endsWith(".svg")) return "image/svg+xml";
  if (pathname.endsWith(".png")) return "image/png";
  if (pathname.endsWith(".ico")) return "image/x-icon";
  return "application/octet-stream";
}
