import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { generatePatchCatalog } from "../server/catalog.js";
import { openAppDatabase } from "../server/db.js";
import { buildProgramChangeMessages, rolandChecksum } from "../shared/jx305.js";

describe("JX-305 MIDI helpers", () => {
  it("calculates the Roland checksum from the manual example", () => {
    expect(rolandChecksum([0x01, 0x00, 0x00, 0x28, 0x05])).toBe(0x52);
  });

  it("builds bank select plus program change messages", () => {
    expect(buildProgramChangeMessages(1, 81, 0, 1)).toEqual([
      [0xb0, 0x00, 81],
      [0xb0, 0x20, 0],
      [0xc0, 0]
    ]);
  });
});

describe("JX-305 catalog", () => {
  it("seeds the preset, user, and card patch spaces", () => {
    const catalog = generatePatchCatalog();
    expect(catalog).toHaveLength(1408);
    expect(catalog.filter((patch) => patch.source === "preset")).toHaveLength(640);
    expect(catalog.filter((patch) => patch.source === "user")).toHaveLength(256);
    expect(catalog.filter((patch) => patch.source === "card")).toHaveLength(512);
  });

  it("uses the documented preset bank mappings", () => {
    const catalog = generatePatchCatalog();
    expect(catalog.find((patch) => patch.id === "preset-a-a11")).toMatchObject({
      name: "Lead TB 1",
      bankSelect: { msb: 81, lsb: 0, program: 1 }
    });
    expect(catalog.find((patch) => patch.id === "preset-j-j88")).toMatchObject({
      name: "Drum Menu",
      bankSelect: { msb: 82, lsb: 0, program: 128 }
    });
  });

  it("assigns practical sound-design tags", () => {
    const catalog = generatePatchCatalog();
    expect(catalog.find((patch) => patch.name === "Dist TB 1")?.tags).toEqual(
      expect.arrayContaining(["acid", "distorted", "tb-303"])
    );
    expect(catalog.find((patch) => patch.name === "St.Ac.Piano")?.tags).toEqual(expect.arrayContaining(["piano"]));
  });
});

describe("app database", () => {
  it("links every patch to an audition placeholder", () => {
    const dir = mkdtempSync(join(tmpdir(), "jx305-test-"));
    const appDb = openAppDatabase(join(dir, "test.sqlite"));
    const lead = appDb.getPatch("preset-a-a11");
    expect(lead?.auditionAssetId).toBe("aud-preset-a-a11");
    const asset = appDb.getAuditionAsset("preset-a-a11");
    expect(asset).toMatchObject({
      patchId: "preset-a-a11",
      analysisVersion: "placeholder-v1",
      uri: null
    });
  });

  it("returns additive tag counts for the current tag filter context", () => {
    const dir = mkdtempSync(join(tmpdir(), "jx305-test-"));
    const appDb = openAppDatabase(join(dir, "test.sqlite"));
    const result = appDb.listPatches({ source: "preset", tags: ["acid"] });
    expect(result.total).toBeGreaterThan(0);
    expect(result.tagCounts.distorted).toBeGreaterThan(0);
    expect(result.tagCounts.piano).toBe(0);
  });
});
