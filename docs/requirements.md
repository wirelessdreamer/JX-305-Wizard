# JX-305 Wizard Requirements

## MVP

- Browse, classify, tag, favorite, search, and select Roland JX-305 patches through safe MIDI actions.
- Treat tags as a first-class browse mode ahead of bank/card browsing, with grouped sound-design tags such as role, character, drum machine family, instrument family, and genre.
- Provide touchscreen-native text entry for patch search using an on-screen keyboard tied to live typeahead filtering.
- Keep destructive writes disabled until backup/restore flows exist.
- Persist patch metadata, user notes, favorites, audition placeholders, MIDI events, analysis features, and generated attempts in SQLite.
- Keep the app usable on touchscreen laptops first, with SBC/kiosk packaging left for a later pass.

## Audition Library

- The browser must expose one audition path for both real hardware and captured previews.
- If the JX-305 is connected, audition sends the safe patch select flow and a note phrase.
- If hardware is disconnected and a captured preview exists, audition plays the local sample.
- If neither is available, audition returns a capture-ready placeholder linked to the patch.
- Audition assets must track exact patch source, bank/program mapping, edit state, MIDI phrase, recording settings, waveform data, level normalization, velocity layers, loop metadata, timbre tags, and analysis version.

## AI Sound Lab

- Natural-language search should return structured recommendations with reasons and temporary tweak suggestions.
- Cloud calls must be optional. Local descriptors and patch metadata are the default fallback.
- Reference audio should remain local by default; the cloud adapter should receive compact descriptors unless explicitly changed.

## Later Epics

- Automated regression capture across the patch catalog.
- Audio feature extraction, similarity search, and waveform thumbnails from real captures.
- Temporary SysEx patch edits, before/after comparison, and guarded user-memory writes after backup.
- Sequencer/RPS/pattern tools once the patch browser and audition library are stable.
