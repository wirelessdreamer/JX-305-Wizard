import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { generatePatchCatalog, makeWaveformSeed } from "./catalog.js";
import type { AuditionAsset, Patch, PatchListResponse, PatchQuery } from "../shared/types.js";

interface PatchRow {
  id: string;
  source: Patch["source"];
  bank: string;
  bank_label: string;
  slot: string;
  name: string;
  category: string;
  tags_json: string;
  msb: number;
  lsb: number;
  program: number;
  favorite: number;
  notes: string | null;
  audition_asset_id: string | null;
}

interface AuditionRow {
  id: string;
  patch_id: string;
  label: string;
  kind: AuditionAsset["kind"];
  uri: string | null;
  duration_ms: number;
  normalized_peak_db: number;
  loop_start_ms: number | null;
  loop_end_ms: number | null;
  velocity_layers_json: string;
  waveform_json: string;
  phrase: string;
  recording_settings: string;
  analysis_version: string;
}

export interface AppDatabase {
  db: DatabaseSync;
  listPatches(query: PatchQuery): PatchListResponse;
  getPatch(id: string): Patch | null;
  setPatchFavorite(id: string, favorite: boolean): Patch | null;
  updatePatchNotes(id: string, notes: string): Patch | null;
  updatePatchTags(id: string, tags: string[]): Patch | null;
  getAuditionAsset(patchId: string): AuditionAsset | null;
  logMidiEvent(message: string): void;
  getLastMidiEvent(): string | null;
}

export function openAppDatabase(databasePath = "data/jx305-wizard.sqlite"): AppDatabase {
  const fullPath = resolve(databasePath);
  mkdirSync(dirname(fullPath), { recursive: true });
  const db = new DatabaseSync(fullPath);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");
  migrate(db);
  seed(db);
  refreshPatchTaxonomy(db);

  return {
    db,
    listPatches(query) {
      const rows = db.prepare("SELECT * FROM patches ORDER BY source, bank, program").all() as unknown as PatchRow[];
      const allPatches = rows.map(rowToPatch);
      const sourceFiltered = applySourceFilter(allPatches, query);
      const bankCandidates = applySearchAndFavoriteFilters(sourceFiltered, query);
      const basePatches = applyBankFilter(bankCandidates, query);
      const activeTags = query.tags ?? [];
      const patches = applyTagFilters(basePatches, activeTags);
      const tags = [...new Set(basePatches.flatMap((patch) => patch.tags))].sort();
      const tagCounts = Object.fromEntries(
        tags.map((tag) => {
          if (activeTags.includes(tag)) return [tag, patches.length];
          const additiveTags = [...activeTags, tag];
          return [tag, applyTagFilters(basePatches, additiveTags).length];
        })
      );

      return {
        patches,
        total: patches.length,
        banks: [...new Set(bankCandidates.map((patch) => patch.bankLabel))],
        tags,
        tagCounts
      };
    },
    getPatch(id) {
      const row = db.prepare("SELECT * FROM patches WHERE id = ?").get(id) as unknown as PatchRow | undefined;
      return row ? rowToPatch(row) : null;
    },
    setPatchFavorite(id, favorite) {
      db.prepare("UPDATE patches SET favorite = ?, updated_at = datetime('now') WHERE id = ?").run(favorite ? 1 : 0, id);
      return this.getPatch(id);
    },
    updatePatchNotes(id, notes) {
      db.prepare("UPDATE patches SET notes = ?, updated_at = datetime('now') WHERE id = ?").run(notes, id);
      return this.getPatch(id);
    },
    updatePatchTags(id, tags) {
      db.prepare("UPDATE patches SET tags_json = ?, updated_at = datetime('now') WHERE id = ?").run(
        JSON.stringify([...new Set(tags)].sort()),
        id
      );
      return this.getPatch(id);
    },
    getAuditionAsset(patchId) {
      const row = db.prepare("SELECT * FROM audition_assets WHERE patch_id = ?").get(patchId) as unknown as
        | AuditionRow
        | undefined;
      return row ? rowToAuditionAsset(row) : null;
    },
    logMidiEvent(message) {
      db.prepare("INSERT INTO midi_events (message) VALUES (?)").run(message);
    },
    getLastMidiEvent() {
      const row = db.prepare("SELECT message FROM midi_events ORDER BY id DESC LIMIT 1").get() as
        | { message: string }
        | undefined;
      return row?.message ?? null;
    }
  };
}

function migrate(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS patches (
      id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      bank TEXT NOT NULL,
      bank_label TEXT NOT NULL,
      slot TEXT NOT NULL,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      tags_json TEXT NOT NULL,
      msb INTEGER NOT NULL,
      lsb INTEGER NOT NULL,
      program INTEGER NOT NULL,
      favorite INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      audition_asset_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_patches_source_bank ON patches(source, bank, program);
    CREATE INDEX IF NOT EXISTS idx_patches_favorite ON patches(favorite);

    CREATE TABLE IF NOT EXISTS audition_assets (
      id TEXT PRIMARY KEY,
      patch_id TEXT NOT NULL REFERENCES patches(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      kind TEXT NOT NULL,
      uri TEXT,
      duration_ms INTEGER NOT NULL,
      normalized_peak_db REAL NOT NULL,
      loop_start_ms INTEGER,
      loop_end_ms INTEGER,
      velocity_layers_json TEXT NOT NULL,
      waveform_json TEXT NOT NULL,
      phrase TEXT NOT NULL,
      recording_settings TEXT NOT NULL,
      analysis_version TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS analysis_features (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      audition_asset_id TEXT NOT NULL REFERENCES audition_assets(id) ON DELETE CASCADE,
      feature_version TEXT NOT NULL,
      centroid REAL,
      brightness REAL,
      noisiness REAL,
      transient_score REAL,
      embedding_json TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS generated_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source_patch_id TEXT REFERENCES patches(id) ON DELETE SET NULL,
      prompt TEXT NOT NULL,
      parameter_delta_json TEXT NOT NULL,
      result_notes TEXT,
      destructive_write INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS midi_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function seed(db: DatabaseSync): void {
  const count = db.prepare("SELECT COUNT(*) AS count FROM patches").get() as { count: number };
  if (count.count > 0) return;

  const insertPatch = db.prepare(`
    INSERT INTO patches (
      id, source, bank, bank_label, slot, name, category, tags_json, msb, lsb, program,
      favorite, notes, audition_asset_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertAsset = db.prepare(`
    INSERT INTO audition_assets (
      id, patch_id, label, kind, uri, duration_ms, normalized_peak_db, loop_start_ms,
      loop_end_ms, velocity_layers_json, waveform_json, phrase, recording_settings, analysis_version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec("BEGIN TRANSACTION;");
  try {
    for (const patch of generatePatchCatalog()) {
      insertPatch.run(
        patch.id,
        patch.source,
        patch.bank,
        patch.bankLabel,
        patch.slot,
        patch.name,
        patch.category,
        JSON.stringify(patch.tags),
        patch.bankSelect.msb,
        patch.bankSelect.lsb,
        patch.bankSelect.program,
        patch.favorite ? 1 : 0,
        patch.notes,
        patch.auditionAssetId
      );

      insertAsset.run(
        patch.auditionAssetId,
        patch.id,
        "JX-305 capture placeholder",
        "phrase",
        null,
        0,
        -1,
        null,
        null,
        JSON.stringify([48, 64, 96, 120]),
        JSON.stringify(makeWaveformSeed(patch.id)),
        defaultPhraseForPatch(patch.category),
        "pending: connect JX-305 audio output and run regression capture",
        "placeholder-v1"
      );
    }
    db.exec("COMMIT;");
  } catch (error) {
    db.exec("ROLLBACK;");
    throw error;
  }
}

function refreshPatchTaxonomy(db: DatabaseSync): void {
  const updatePatch = db.prepare(`
    UPDATE patches
    SET source = ?, bank = ?, bank_label = ?, slot = ?, name = ?, category = ?,
        tags_json = ?, msb = ?, lsb = ?, program = ?, audition_asset_id = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `);
  const insertAsset = db.prepare(`
    INSERT OR IGNORE INTO audition_assets (
      id, patch_id, label, kind, uri, duration_ms, normalized_peak_db, loop_start_ms,
      loop_end_ms, velocity_layers_json, waveform_json, phrase, recording_settings, analysis_version
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec("BEGIN TRANSACTION;");
  try {
    for (const patch of generatePatchCatalog()) {
      updatePatch.run(
        patch.source,
        patch.bank,
        patch.bankLabel,
        patch.slot,
        patch.name,
        patch.category,
        JSON.stringify(patch.tags),
        patch.bankSelect.msb,
        patch.bankSelect.lsb,
        patch.bankSelect.program,
        patch.auditionAssetId,
        patch.id
      );
      insertAsset.run(
        patch.auditionAssetId,
        patch.id,
        "JX-305 capture placeholder",
        "phrase",
        null,
        0,
        -1,
        null,
        null,
        JSON.stringify([48, 64, 96, 120]),
        JSON.stringify(makeWaveformSeed(patch.id)),
        defaultPhraseForPatch(patch.category),
        "pending: connect JX-305 audio output and run regression capture",
        "placeholder-v1"
      );
    }
    db.exec("COMMIT;");
  } catch (error) {
    db.exec("ROLLBACK;");
    throw error;
  }
}

function defaultPhraseForPatch(category: string): string {
  if (category === "Rhythm") return "C2 D2 F#2 A#2 C3";
  if (category === "Bass" || category === "Acid") return "C2 C2 G1 A#1 C2";
  if (category === "Pad / Strings") return "C3 G3 D4 sustain";
  if (category === "FX / Hit") return "C3 one-shot";
  return "C3 E3 G3 C4";
}

function applySourceFilter(patches: Patch[], query: PatchQuery): Patch[] {
  if (query.source && query.source !== "all") {
    return patches.filter((patch) => patch.source === query.source);
  }
  return patches;
}

function applySearchAndFavoriteFilters(patches: Patch[], query: PatchQuery): Patch[] {
  let filtered = patches;
  if (query.favoritesOnly) {
    filtered = filtered.filter((patch) => patch.favorite);
  }
  if (query.query?.trim()) {
    const needle = query.query.trim().toLowerCase();
    filtered = filtered.filter((patch) =>
      [patch.name, patch.slot, patch.bankLabel, patch.category, patch.notes, ...patch.tags]
        .join(" ")
        .toLowerCase()
        .includes(needle)
    );
  }
  return filtered;
}

function applyBankFilter(patches: Patch[], query: PatchQuery): Patch[] {
  if (query.bank) {
    return patches.filter((patch) => patch.bankLabel === query.bank);
  }
  return patches;
}

function applyTagFilters(patches: Patch[], tags: string[]): Patch[] {
  if (!tags.length) return patches;
  return patches.filter((patch) => tags.every((tag) => patch.tags.includes(tag)));
}

function rowToPatch(row: PatchRow): Patch {
  return {
    id: row.id,
    source: row.source,
    bank: row.bank,
    bankLabel: row.bank_label,
    slot: row.slot,
    name: row.name,
    category: row.category,
    tags: JSON.parse(row.tags_json) as string[],
    bankSelect: {
      msb: row.msb,
      lsb: row.lsb,
      program: row.program
    },
    favorite: row.favorite === 1,
    notes: row.notes ?? "",
    auditionAssetId: row.audition_asset_id
  };
}

function rowToAuditionAsset(row: AuditionRow): AuditionAsset {
  return {
    id: row.id,
    patchId: row.patch_id,
    label: row.label,
    kind: row.kind,
    uri: row.uri,
    durationMs: row.duration_ms,
    normalizedPeakDb: row.normalized_peak_db,
    loopStartMs: row.loop_start_ms,
    loopEndMs: row.loop_end_ms,
    velocityLayers: JSON.parse(row.velocity_layers_json) as number[],
    waveform: JSON.parse(row.waveform_json) as number[],
    phrase: row.phrase,
    recordingSettings: row.recording_settings,
    analysisVersion: row.analysis_version
  };
}
