import {
  Activity,
  AudioLines,
  Brain,
  Cable,
  Database,
  Filter,
  Heart,
  Keyboard,
  Play,
  Search,
  Shield,
  Sparkles,
  Star,
  Tags,
  Volume2,
  X
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  aiSearch,
  auditionPatch,
  connectMidi,
  fetchAudition,
  fetchMidiStatus,
  fetchPatches,
  panicMidi,
  selectPatch,
  updateFavorite
} from "./api";
import type { AiSearchResponse, AuditionAsset, AuditionResponse, MidiStatus, Patch } from "../shared/types";

type BrowserMode = "tags" | "preset" | "user" | "card" | "all";

const sourceOptions = [
  { id: "tags", label: "Tags" },
  { id: "preset", label: "Preset" },
  { id: "all", label: "All" },
  { id: "user", label: "User" },
  { id: "card", label: "Card" }
] satisfies Array<{ id: BrowserMode; label: string }>;

const tagLibrary = [
  { title: "Role", tags: ["lead", "bass", "acid", "piano", "keys", "organ", "pad", "strings", "vocal", "rhythm", "drum-kit", "fx"] },
  { title: "Character", tags: ["distorted", "bright", "dark", "warm", "resonant", "motion", "pluck", "stab", "wide", "lo-fi", "metallic"] },
  { title: "Drums", tags: ["kick", "snare", "clap", "hat", "percussion", "tr-808", "tr-909", "tr-606", "tr-707", "cr-78"] },
  { title: "Instrument", tags: ["guitar", "brass", "winds", "bell", "electric-piano", "instrumental", "analog", "vintage-roland"] },
  { title: "Genre", tags: ["techno", "house", "jungle", "drum-and-bass", "hip-hop", "ambient", "classic-drum"] }
];

const keyboardRows = [
  ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"],
  ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L"],
  ["Z", "X", "C", "V", "B", "N", "M"]
];

export default function App() {
  const [patches, setPatches] = useState<Patch[]>([]);
  const [banks, setBanks] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagCounts, setTagCounts] = useState<Record<string, number>>({});
  const [query, setQuery] = useState("");
  const [source, setSource] = useState<BrowserMode>("tags");
  const [bank, setBank] = useState("");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [activeTags, setActiveTags] = useState<string[]>([]);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [selectedPatch, setSelectedPatch] = useState<Patch | null>(null);
  const [midiStatus, setMidiStatus] = useState<MidiStatus | null>(null);
  const [audition, setAudition] = useState<AuditionAsset | null>(null);
  const [lastAudition, setLastAudition] = useState<AuditionResponse | null>(null);
  const [aiPrompt, setAiPrompt] = useState("acid bass with vocal motion");
  const [aiResult, setAiResult] = useState<AiSearchResponse | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const params = useMemo(() => {
    const next = new URLSearchParams();
    if (query) next.set("query", query);
    next.set("source", source === "tags" ? "preset" : source);
    if (bank) next.set("bank", bank);
    if (favoritesOnly) next.set("favoritesOnly", "true");
    if (activeTags.length) next.set("tags", activeTags.join(","));
    return next;
  }, [activeTags, bank, favoritesOnly, query, source]);

  useEffect(() => {
    void refresh();
  }, [params]);

  useEffect(() => {
    void fetchMidiStatus().then(setMidiStatus).catch((err: Error) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!selectedPatch) return;
    void fetchAudition(selectedPatch.id).then(setAudition).catch(() => setAudition(null));
  }, [selectedPatch]);

  const browserTags = tags.filter((tag) => !isUtilityTag(tag));
  const groupedTags = tagLibrary
    .map((group) => ({
      ...group,
      tags: group.tags.filter((tag) => browserTags.includes(tag))
    }))
    .filter((group) => group.tags.length > 0);
  const groupedTagSet = new Set(groupedTags.flatMap((group) => group.tags));
  const moreTags = browserTags.filter((tag) => !groupedTagSet.has(tag)).slice(0, source === "tags" ? 40 : 12);
  const typeaheadSuggestions = makeTypeaheadSuggestions(
    query,
    browserTags.filter((tag) => (tagCounts[tag] ?? 0) > 0 || activeTags.includes(tag)),
    patches
  );

  async function refresh() {
    try {
      setError(null);
      const result = await fetchPatches(params);
      setPatches(result.patches);
      setBanks(result.banks);
      setTags(result.tags);
      setTagCounts(result.tagCounts);
      setSelectedPatch((current) => {
        if (current && result.patches.some((patch) => patch.id === current.id)) return current;
        return result.patches[0] ?? null;
      });
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleSelect(patch: Patch) {
    setSelectedPatch(patch);
    setBusy("select");
    try {
      const result = await selectPatch(patch.id);
      setMidiStatus(result.status);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function handleAudition(patch: Patch) {
    setSelectedPatch(patch);
    setBusy("audition");
    try {
      const result = await auditionPatch(patch.id);
      setLastAudition(result);
      setAudition(result.asset);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function handleFavorite(patch: Patch) {
    const updated = await updateFavorite(patch.id, !patch.favorite);
    setPatches((current) => current.map((item) => (item.id === updated.id ? updated : item)));
    setSelectedPatch((current) => (current?.id === updated.id ? updated : current));
  }

  async function handleAiSearch() {
    setBusy("ai");
    try {
      setAiResult(await aiSearch(aiPrompt));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function handleMidiConnect() {
    setMidiStatus(await connectMidi());
  }

  async function handlePanic() {
    setMidiStatus(await panicMidi());
  }

  function toggleTag(tag: string) {
    setActiveTags((current) => (current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag]));
  }

  function renderTagButton(tag: string) {
    const active = activeTags.includes(tag);
    const count = tagCounts[tag] ?? 0;
    const disabled = !active && count === 0;
    return (
      <button
        key={tag}
        className={active ? "tag active" : disabled ? "tag disabled" : "tag"}
        disabled={disabled}
        onClick={() => toggleTag(tag)}
        type="button"
      >
        <span>{formatTag(tag)}</span>
        <b>{count}</b>
      </button>
    );
  }

  function handleSourceChange(nextSource: BrowserMode) {
    setSource(nextSource);
    if (nextSource === "tags") setBank("");
  }

  function handleKeyboardKey(key: string) {
    if (key === "backspace") {
      setQuery((current) => current.slice(0, -1));
      return;
    }
    if (key === "clear") {
      setQuery("");
      return;
    }
    if (key === "space") {
      setQuery((current) => (current.endsWith(" ") || !current ? current : `${current} `));
      return;
    }
    setQuery((current) => `${current}${key.toLowerCase()}`);
  }

  return (
    <main className={keyboardOpen ? "shell keyboard-active" : "shell"}>
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <Keyboard size={24} />
          </div>
          <div>
            <h1>JX-305 Wizard</h1>
            <p>Patch browser, audition library, and AI sound lab</p>
          </div>
        </div>
        <div className="status-strip">
          <StatusPill icon={<Cable size={16} />} label={midiStatus?.connected ? "MIDI linked" : "MIDI mock"} tone={midiStatus?.connected ? "good" : "warn"} />
          <StatusPill icon={<Shield size={16} />} label="Write safe" tone="good" />
          <StatusPill icon={<Database size={16} />} label={`${patches.length} visible`} tone="neutral" />
        </div>
      </header>

      <section className="workspace">
        <aside className="browser-panel">
          <div className="segmented" aria-label="Patch source">
            {sourceOptions.map((option) => (
              <button
                key={option.id}
                className={source === option.id ? "active" : ""}
                onClick={() => handleSourceChange(option.id)}
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className={source === "tags" ? "tag-browser expanded" : "tag-browser"} aria-label="Tag browser">
            <div className="filter-heading">
              <Tags size={16} />
              <span>Tag Browser</span>
              {activeTags.length > 0 && (
                <button className="toggle" onClick={() => setActiveTags([])} type="button">
                  Clear
                </button>
              )}
            </div>
            {groupedTags.map((group) => (
              <div className="tag-group" key={group.title}>
                <span>{group.title}</span>
                <div className="tag-cloud">
                  {group.tags.map(renderTagButton)}
                </div>
              </div>
            ))}
            {moreTags.length > 0 && (
              <div className="tag-group">
                <span>More</span>
                <div className="tag-cloud">
                  {moreTags.map(renderTagButton)}
                </div>
              </div>
            )}
          </div>

          <div className="bank-grid" aria-label="Banks">
            <button className={!bank ? "active" : ""} onClick={() => setBank("")} type="button">
              All Banks
            </button>
            {banks.map((item) => (
              <button key={item} className={bank === item ? "active" : ""} onClick={() => setBank(item)} type="button">
                {item}
              </button>
            ))}
          </div>

          <div className="filter-heading">
            <Filter size={16} />
            <span>Filters</span>
            <button className={favoritesOnly ? "toggle active" : "toggle"} onClick={() => setFavoritesOnly(!favoritesOnly)} type="button">
              <Heart size={15} />
              Favorites
            </button>
          </div>
        </aside>

        <section className="patch-list" aria-label="Patch results">
          <div className="patch-search-panel">
            <div className="search-row">
              <Search size={24} />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onFocus={() => setKeyboardOpen(true)}
                placeholder="Find acid, piano, distorted, 808..."
              />
              {query && (
                <button className="icon-button" onClick={() => setQuery("")} title="Clear search" type="button">
                  <X size={20} />
                </button>
              )}
              <button className={keyboardOpen ? "icon-button active" : "icon-button"} onClick={() => setKeyboardOpen(!keyboardOpen)} title="Touch keyboard" type="button">
                <Keyboard size={20} />
              </button>
            </div>

            {typeaheadSuggestions.length > 0 && (
              <div className="typeahead" aria-label="Typeahead suggestions">
                {typeaheadSuggestions.map((suggestion) => (
                  <button
                    key={`${suggestion.kind}-${suggestion.value}`}
                    className={suggestion.kind === "tag" ? "suggestion tag-suggestion" : "suggestion"}
                    onClick={() => {
                      if (suggestion.kind === "tag") {
                        setActiveTags((current) => (current.includes(suggestion.value) ? current : [...current, suggestion.value]));
                        setQuery("");
                      } else {
                        const match = patches.find((patch) => patch.id === suggestion.value);
                        if (match) setSelectedPatch(match);
                        setQuery(suggestion.label);
                      }
                    }}
                    type="button"
                  >
                    <span>{suggestion.kind === "tag" ? "Tag" : "Patch"}</span>
                    {formatTag(suggestion.label)}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="list-header">
            <div>
              <span className="eyebrow">Patch Crate</span>
              <h2>{patches.length} matches</h2>
            </div>
            <div className="list-actions">
              <button className="command" onClick={handleMidiConnect} type="button">
                <Cable size={17} />
                Connect
              </button>
              <button className="command danger" onClick={handlePanic} type="button">
                <Activity size={17} />
                Panic
              </button>
            </div>
          </div>

          <div className="rows">
            {patches.slice(0, 180).map((patch) => (
              <div
                className={selectedPatch?.id === patch.id ? "patch-row selected" : "patch-row"}
                key={patch.id}
                onClick={() => setSelectedPatch(patch)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") setSelectedPatch(patch);
                }}
                role="button"
                tabIndex={0}
              >
                <span className="slot">{patch.slot.replace(`${patch.bank}:`, "")}</span>
                <span className="patch-name">{patch.name}</span>
                <span className="category">{patch.category}</span>
                <span className="midi-map">
                  {patch.bankSelect.msb}/{patch.bankSelect.lsb}/{patch.bankSelect.program}
                </span>
                <span className="row-actions">
                  <button
                    className="icon-button"
                    onClick={(event) => {
                      event.stopPropagation();
                      void handleSelect(patch);
                    }}
                    title="Select patch"
                    type="button"
                  >
                    <Keyboard size={16} />
                  </button>
                  <button
                    className="icon-button"
                    onClick={(event) => {
                      event.stopPropagation();
                      void handleAudition(patch);
                    }}
                    title="Audition patch"
                    type="button"
                  >
                    <Play size={16} />
                  </button>
                  <button
                    className={patch.favorite ? "icon-button favorite" : "icon-button"}
                    onClick={(event) => {
                      event.stopPropagation();
                      void handleFavorite(patch);
                    }}
                    title="Toggle favorite"
                    type="button"
                  >
                    <Star size={16} />
                  </button>
                </span>
              </div>
            ))}
          </div>
        </section>

        <aside className="detail-panel">
          {selectedPatch ? (
            <>
              <div className="detail-head">
                <div>
                  <span className="eyebrow">{selectedPatch.bankLabel} / {selectedPatch.slot}</span>
                  <h2>{selectedPatch.name}</h2>
                </div>
                <button className={selectedPatch.favorite ? "icon-button favorite" : "icon-button"} onClick={() => void handleFavorite(selectedPatch)} type="button" title="Toggle favorite">
                  <Star size={18} />
                </button>
              </div>

              <div className="synth-visual">
                <div className="knob-row">
                  {["Cutoff", "Res", "LFO", "Env", "FX"].map((label) => (
                    <span key={label}>
                      <i />
                      {label}
                    </span>
                  ))}
                </div>
                <div className="keys" aria-hidden="true">
                  {Array.from({ length: 22 }, (_, index) => (
                    <span key={index} className={index % 7 === 1 || index % 7 === 3 || index % 7 === 6 ? "black" : ""} />
                  ))}
                </div>
              </div>

              <div className="metadata-grid">
                <Metric label="Category" value={selectedPatch.category} />
                <Metric label="Source" value={selectedPatch.source} />
                <Metric label="Bank Select" value={`${selectedPatch.bankSelect.msb} / ${selectedPatch.bankSelect.lsb}`} />
                <Metric label="Program" value={String(selectedPatch.bankSelect.program)} />
              </div>

              <div className="action-row">
                <button className="primary" onClick={() => void handleSelect(selectedPatch)} type="button">
                  <Keyboard size={18} />
                  Select
                </button>
                <button className="primary warm" onClick={() => void handleAudition(selectedPatch)} type="button">
                  <Volume2 size={18} />
                  Audition
                </button>
              </div>

              <section className="audition-module">
                <div className="module-title">
                  <AudioLines size={17} />
                  <span>Audition Library</span>
                  <small>{lastAudition?.mode ?? (audition?.uri ? "library" : "pending")}</small>
                </div>
                <Waveform values={audition?.waveform ?? []} />
                <div className="audition-meta">
                  <span>{audition?.phrase ?? "C3 E3 G3 C4"}</span>
                  <span>{audition?.analysisVersion ?? "placeholder-v1"}</span>
                </div>
                {lastAudition && <p className="notice">{lastAudition.message}</p>}
              </section>

              <section className="tag-module">
                <div className="module-title">
                  <Tags size={17} />
                  <span>Timbre Tags</span>
                </div>
                <div className="tag-cloud compact">
                  {selectedPatch.tags.map((tag) => (
                    !isUtilityTag(tag) && <span key={tag} className="tag readonly">
                      {formatTag(tag)}
                    </span>
                  ))}
                </div>
              </section>
            </>
          ) : (
            <div className="empty-state">No patch selected.</div>
          )}
        </aside>
      </section>

      {keyboardOpen && <TouchKeyboard onKey={handleKeyboardKey} onClose={() => setKeyboardOpen(false)} />}

      <section className="ai-dock">
        <div className="ai-entry">
          <Brain size={20} />
          <input value={aiPrompt} onChange={(event) => setAiPrompt(event.target.value)} />
          <button className="primary" onClick={handleAiSearch} type="button">
            <Sparkles size={18} />
            Ask
          </button>
        </div>
        <div className="recommendations">
          {(aiResult?.recommendations ?? []).map((item) => {
            const patch = patches.find((candidate) => candidate.id === item.patchId);
            return (
              <button key={item.patchId} className="rec" onClick={() => patch && setSelectedPatch(patch)} type="button">
                <strong>{patch?.name ?? item.patchId}</strong>
                <span>{Math.round(item.score * 100)}%</span>
                <small>{item.reason}</small>
              </button>
            );
          })}
        </div>
      </section>

      {(busy || error || midiStatus?.lastEvent) && (
        <footer className="event-bar">
          <span>{busy ? `Working: ${busy}` : error ?? midiStatus?.lastEvent}</span>
        </footer>
      )}
    </main>
  );
}

function TouchKeyboard({ onKey, onClose }: { onKey: (key: string) => void; onClose: () => void }) {
  return (
    <div className="touch-keyboard" aria-label="Touch keyboard">
      {keyboardRows.map((row) => (
        <div className="keyboard-row" key={row.join("")}>
          {row.map((key) => (
            <button key={key} onClick={() => onKey(key)} type="button">
              {key}
            </button>
          ))}
        </div>
      ))}
      <div className="keyboard-row command-row">
        <button onClick={() => onKey("space")} type="button">
          Space
        </button>
        <button onClick={() => onKey("backspace")} type="button">
          Back
        </button>
        <button onClick={() => onKey("clear")} type="button">
          Clear
        </button>
        <button onClick={onClose} type="button">
          Hide
        </button>
      </div>
    </div>
  );
}

function StatusPill({ icon, label, tone }: { icon: React.ReactNode; label: string; tone: "good" | "warn" | "neutral" }) {
  return (
    <span className={`status-pill ${tone}`}>
      {icon}
      {label}
    </span>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Waveform({ values }: { values: number[] }) {
  const data = values.length ? values : Array.from({ length: 48 }, (_, index) => Math.abs(Math.sin(index / 3)) * 0.8 + 0.1);
  return (
    <div className="waveform" aria-label="Waveform preview">
      {data.map((value, index) => (
        <i key={index} style={{ height: `${Math.max(8, value * 72)}px` }} />
      ))}
    </div>
  );
}

function isUtilityTag(tag: string): boolean {
  return tag === "preset" || tag === "user" || tag === "card" || /^(preset|user|card)-[a-z]+$/.test(tag);
}

function formatTag(tag: string): string {
  return tag
    .split("-")
    .map((part) => (part.length <= 3 && /\d/.test(part) ? part.toUpperCase() : `${part.charAt(0).toUpperCase()}${part.slice(1)}`))
    .join(" ");
}

function makeTypeaheadSuggestions(query: string, tags: string[], patches: Patch[]) {
  const needle = query.trim().toLowerCase();
  if (needle.length < 2) return [];
  const tagMatches = tags
    .filter((tag) => tag.includes(needle))
    .slice(0, 5)
    .map((tag) => ({ kind: "tag" as const, label: tag, value: tag }));
  const patchMatches = patches
    .filter((patch) => patch.name.toLowerCase().includes(needle))
    .slice(0, 4)
    .map((patch) => ({ kind: "patch" as const, label: patch.name, value: patch.id }));
  return [...tagMatches, ...patchMatches];
}
