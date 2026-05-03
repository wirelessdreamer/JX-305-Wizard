import cors from "cors";
import express from "express";
import { z } from "zod";
import { searchPatchesWithAi } from "./ai.js";
import { openAppDatabase } from "./db.js";
import { createMidiAdapter } from "./midi.js";
import type { PatchQuery } from "../shared/types.js";

const app = express();
const port = Number(process.env.PORT ?? 3050);
const database = openAppDatabase(process.env.JX305_DB_PATH);
const midi = createMidiAdapter();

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

app.listen(port, () => {
  console.log(`JX-305 Wizard API listening on http://localhost:${port}`);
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
