export type PatchSource = "preset" | "user" | "card";

export type AuditionMode = "hardware" | "library" | "missing";

export interface BankSelect {
  msb: number;
  lsb: number;
  program: number;
}

export interface Patch {
  id: string;
  source: PatchSource;
  bank: string;
  bankLabel: string;
  slot: string;
  name: string;
  category: string;
  tags: string[];
  bankSelect: BankSelect;
  favorite: boolean;
  notes: string;
  auditionAssetId: string | null;
}

export interface AuditionAsset {
  id: string;
  patchId: string;
  label: string;
  kind: "one-shot" | "phrase" | "loop";
  uri: string | null;
  durationMs: number;
  normalizedPeakDb: number;
  loopStartMs: number | null;
  loopEndMs: number | null;
  velocityLayers: number[];
  waveform: number[];
  phrase: string;
  recordingSettings: string;
  analysisVersion: string;
}

export interface MidiStatus {
  mode: "mock" | "hardware";
  connected: boolean;
  inputName: string | null;
  outputName: string | null;
  lastEvent: string | null;
  destructiveWritesEnabled: boolean;
}

export interface PatchQuery {
  query?: string;
  bank?: string;
  source?: PatchSource | "all";
  favoritesOnly?: boolean;
  tags?: string[];
}

export interface PatchListResponse {
  patches: Patch[];
  total: number;
  banks: string[];
  tags: string[];
  tagCounts: Record<string, number>;
}

export interface AuditionResponse {
  mode: AuditionMode;
  patch: Patch;
  asset: AuditionAsset | null;
  message: string;
}

export interface AiPatchRecommendation {
  patchId: string;
  score: number;
  reason: string;
  suggestedTweaks: string[];
}

export interface AiSearchResponse {
  query: string;
  recommendations: AiPatchRecommendation[];
  mode: "local" | "openai";
}
