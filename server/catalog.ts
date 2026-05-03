import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getAsset, isSea } from "node:sea";
import { fileURLToPath } from "node:url";
import type { BankSelect, Patch, PatchSource } from "../shared/types.js";

interface PresetSeed {
  slot: string;
  program: number;
  name: string;
}

interface BankSpec {
  source: PatchSource;
  bank: string;
  bankLabel: string;
  msb: number;
  lsb: number;
  programOffset: number;
}

const presetSeeds = loadPresetSeeds();

const presetSpecs: Record<string, BankSpec> = {
  A: { source: "preset", bank: "A", bankLabel: "Preset A", msb: 81, lsb: 0, programOffset: 0 },
  B: { source: "preset", bank: "B", bankLabel: "Preset B", msb: 81, lsb: 0, programOffset: 64 },
  C: { source: "preset", bank: "C", bankLabel: "Preset C", msb: 81, lsb: 1, programOffset: 0 },
  D: { source: "preset", bank: "D", bankLabel: "Preset D", msb: 81, lsb: 1, programOffset: 64 },
  E: { source: "preset", bank: "E", bankLabel: "Preset E", msb: 81, lsb: 2, programOffset: 0 },
  F: { source: "preset", bank: "F", bankLabel: "Preset F", msb: 81, lsb: 2, programOffset: 64 },
  G: { source: "preset", bank: "G", bankLabel: "Preset G", msb: 81, lsb: 3, programOffset: 0 },
  H: { source: "preset", bank: "H", bankLabel: "Preset H", msb: 81, lsb: 3, programOffset: 64 },
  I: { source: "preset", bank: "I", bankLabel: "Preset I", msb: 82, lsb: 0, programOffset: 0 },
  J: { source: "preset", bank: "J", bankLabel: "Preset J", msb: 82, lsb: 0, programOffset: 64 }
};

const userSpecs: BankSpec[] = [
  { source: "user", bank: "UA", bankLabel: "User A", msb: 85, lsb: 0, programOffset: 0 },
  { source: "user", bank: "UB", bankLabel: "User B", msb: 85, lsb: 0, programOffset: 64 },
  { source: "user", bank: "UC", bankLabel: "User C", msb: 85, lsb: 1, programOffset: 0 },
  { source: "user", bank: "UD", bankLabel: "User D", msb: 85, lsb: 1, programOffset: 64 }
];

const cardSpecs: BankSpec[] = [
  { source: "card", bank: "CA", bankLabel: "Card A", msb: 86, lsb: 0, programOffset: 0 },
  { source: "card", bank: "CB", bankLabel: "Card B", msb: 86, lsb: 0, programOffset: 64 },
  { source: "card", bank: "CC", bankLabel: "Card C", msb: 86, lsb: 1, programOffset: 0 },
  { source: "card", bank: "CD", bankLabel: "Card D", msb: 86, lsb: 1, programOffset: 64 },
  { source: "card", bank: "CE", bankLabel: "Card E", msb: 86, lsb: 2, programOffset: 0 },
  { source: "card", bank: "CF", bankLabel: "Card F", msb: 86, lsb: 2, programOffset: 64 },
  { source: "card", bank: "CG", bankLabel: "Card G", msb: 86, lsb: 3, programOffset: 0 },
  { source: "card", bank: "CH", bankLabel: "Card H", msb: 86, lsb: 3, programOffset: 64 }
];

export function generatePatchCatalog(): Patch[] {
  const presets = presetSeeds.map((seed) => {
    const bank = seed.slot[0];
    const spec = presetSpecs[bank];
    return makePatch(spec, seed.slot, seed.name, seed.program);
  });

  const users = userSpecs.flatMap((spec) =>
    makeSlots().map((slot, index) =>
      makePatch(spec, `${spec.bank}:${slot}`, `${spec.bankLabel} ${slot}`, spec.programOffset + index + 1)
    )
  );

  const cards = cardSpecs.flatMap((spec) =>
    makeSlots().map((slot, index) =>
      makePatch(spec, `${spec.bank}:${slot}`, `${spec.bankLabel} ${slot}`, spec.programOffset + index + 1)
    )
  );

  return [...presets, ...users, ...cards];
}

export function inferCategory(name: string, source: PatchSource): string {
  const text = name.toLowerCase();
  if (source !== "preset") return source === "user" ? "User Patch" : "Card Patch";
  if (/(tb|303|acid)/.test(text)) return "Acid";
  if (/bass|bs\b|b-s|slap|fretless/.test(text)) return "Bass";
  if (/lead|mini|moog|square|saw|mg /.test(text)) return "Lead";
  if (/piano|pno|rhodes/.test(text)) return "Piano";
  if (/organ|clavi|accordion|harmonica|harpsi/.test(text)) return "Keys";
  if (/pad|atmos|warm|slow|stack|str|string|violin|pizz/.test(text)) return "Pad / Strings";
  if (/gtr|guitar/.test(text)) return "Guitar";
  if (/vox|voco|voice|choir|robot|talk/.test(text)) return "Vocal";
  if (/brass|horn|tuba|trombone|tp\b/.test(text)) return "Brass";
  if (/sax|oboe|clarinet|flute|bagpipe/.test(text)) return "Winds";
  if (/kick|snr|snare|clap|hh|hat|tom|perc|drum|menu|rim|808|909|606|707/.test(text)) return "Rhythm";
  if (/noise|fx|hit|seashore|bird|rewind|stop|ao!|ha!|random/.test(text)) return "FX / Hit";
  return "Synth";
}

export function inferTags(name: string, source: PatchSource, bankLabel: string): string[] {
  const text = name.toLowerCase();
  const category = inferCategory(name, source);
  const tags = new Set<string>([source, slugify(bankLabel), slugify(category)]);
  const checks: Array<[RegExp, string]> = [
    [/(tb|303|acid)/, "acid"],
    [/(tb|303|acid)/, "tb-303"],
    [/(lead|solo|mini|moog|square|saw|sync)/, "lead"],
    [/(bass|bs\b|b-s|slap|fretless|sub)/, "bass"],
    [/(piano|pno|rhodes|ep\b|e\.piano|st\.ac)/, "piano"],
    [/(rhodes|ep\b|e\.piano)/, "electric-piano"],
    [/(organ|rotary|x-org)/, "organ"],
    [/(clavi|harpsi|accordion|harmonica|bandoneon)/, "keys"],
    [/(pad|atmos|warm|slow|dawn|cloud|film|cave)/, "pad"],
    [/(str|string|violin|pizz|contrabass|marcato|oct\. strings|chambers)/, "strings"],
    [/(gtr|guitar)/, "guitar"],
    [/(vox|voco|voice|choir|robot|talk|vocode)/, "vocal"],
    [/(brass|horn|tuba|trombone|tp\b)/, "brass"],
    [/(sax|oboe|clarinet|flute|bagpipe)/, "winds"],
    [/(kick|bd\b|snr|snare|clap|hh|hat|tom|perc|drum|rim|808|909|606|707|cr78)/, "rhythm"],
    [/(kick|bd\b)/, "kick"],
    [/(snr|snare)/, "snare"],
    [/(clap)/, "clap"],
    [/(hh|hat|ohh|chh|phh)/, "hat"],
    [/(tom|perc|agogo|cuica|pandeiro|surdo|tabla|dolak)/, "percussion"],
    [/(menu)/, "drum-kit"],
    [/(noise|fx|seashore|bird|rewind|stop|ao!|ha!|random|scratch)/, "fx"],
    [/(hit|stab|orch chd|org chd|balapchd)/, "hit"],
    [/(bell|glock|kalimba|timpani|steel drum)/, "bell"],
    [/(dist|fuzz|gabba|hard|drive|overdrive)/, "distorted"],
    [/(bright|metal|classy|sharp)/, "bright"],
    [/(hush|soft|slow|warm|mellow|sweet)/, "warm"],
    [/(dark|deep|low|sub|def bass|system bass)/, "dark"],
    [/(rezo|rez|resonance|filter|wah)/, "resonant"],
    [/(sweep|sprang|motion|phaz|phase|tremolo|auto|lfo)/, "motion"],
    [/(pluck|pizz|clavi|mute|stac|short)/, "pluck"],
    [/(stab|hit|chd|chord)/, "stab"],
    [/(noise|lo-fi|lofi|vinyl|tape|radio)/, "lo-fi"],
    [/(digital|digi|fm|metal|bell)/, "metallic"],
    [/(wide|stack|ensemble|str\/brs|strings&chor|hybrid)/, "wide"],
    [/(808|tr808)/, "tr-808"],
    [/(909|tr909)/, "tr-909"],
    [/(606|tr606)/, "tr-606"],
    [/(707|tr707)/, "tr-707"],
    [/(cr78|cheaps)/, "cr-78"],
    [/(jp8|ju2|juno|moog|ob|mg )/, "vintage-roland"],
    [/(analog|jp8|ju2|juno|moog|ob|mg |tb)/, "analog"],
    [/(house)/, "house"],
    [/(jungle|ragga|drum'n'bass|drum & bass)/, "jungle"],
    [/(drum'n'bass|drum & bass)/, "drum-and-bass"],
    [/(hip-hop|hip |headz|rap|r&b)/, "hip-hop"],
    [/(techno|rave|hardcore|goa)/, "techno"],
    [/(ambient|seashore|atmos)/, "ambient"],
    [/(playable|piano|organ|gtr|guitar|brass|horn|sax|flute|oboe|clarinet|strings)/, "instrumental"]
  ];

  for (const [pattern, tag] of checks) {
    if (pattern.test(text)) tags.add(tag);
  }

  return [...tags].sort();
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function makeWaveformSeed(id: string): number[] {
  let seed = 0;
  for (const char of id) seed = (seed * 31 + char.charCodeAt(0)) % 9973;
  return Array.from({ length: 48 }, (_, index) => {
    const value = Math.sin((index + 1) * ((seed % 11) + 2)) * 0.35 + Math.sin((index + seed) / 5) * 0.45;
    return Number(Math.max(0.05, Math.min(1, Math.abs(value))).toFixed(3));
  });
}

function makePatch(spec: BankSpec, slot: string, name: string, program: number): Patch {
  const id = `${spec.source}-${spec.bank}-${slot.replace(":", "-")}`.toLowerCase();
  const bankSelect: BankSelect = { msb: spec.msb, lsb: spec.lsb, program };
  return {
    id,
    source: spec.source,
    bank: spec.bank,
    bankLabel: spec.bankLabel,
    slot,
    name,
    category: inferCategory(name, spec.source),
    tags: inferTags(name, spec.source, spec.bankLabel),
    bankSelect,
    favorite: false,
    notes: "",
    auditionAssetId: `aud-${id}`
  };
}

function makeSlots(): string[] {
  const slots: string[] = [];
  for (let row = 1; row <= 8; row += 1) {
    for (let col = 1; col <= 8; col += 1) {
      slots.push(`${row}${col}`);
    }
  }
  return slots;
}

function loadPresetSeeds(): PresetSeed[] {
  if (isSea()) {
    return JSON.parse(getAsset("server/data/preset-patches.json", "utf8")) as PresetSeed[];
  }
  const currentDir = dirname(fileURLToPath(import.meta.url));
  return JSON.parse(readFileSync(join(currentDir, "data", "preset-patches.json"), "utf8")) as PresetSeed[];
}
