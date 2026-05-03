# JX-305 Wizard

Local-first touchscreen patch browser and sound-lab shell for the Roland JX-305.

## What Works Now

- React/Vite app for browsing the JX-305 catalog by source, bank, tags, text search, and favorites.
- Express API with SQLite persistence for patches, audition placeholders, MIDI events, analysis records, and generated patch attempts.
- Accurate preset patch seed data for all 640 JX-305 preset patches, plus modeled user and card banks from the MIDI implementation chart.
- Safe MIDI abstraction in mock mode: Bank Select and Program Change are built and logged, with destructive writes disabled.
- Audition flow shared between hardware and the future sample library. If hardware is disconnected and no captured audio exists, the API returns the linked placeholder cleanly.
- Local heuristic AI search, with an OpenAI Responses API adapter enabled when `OPENAI_API_KEY` is present.
- Three standalone clickable prototypes in `prototypes/`.

## Run

```powershell
npm install
npm run dev
```

The app runs at `http://localhost:5173`; the API runs at `http://localhost:3050`.

## Useful Commands

```powershell
npm test
npm run build
```

## Safety Defaults

- User/card patch writes are not implemented.
- SysEx helpers exist for checksum/message construction, but the running MIDI adapter is mock-only.
- Captured audio is represented by placeholder audition assets until the regression capture pipeline is added.

## Prototype Files

- `prototypes/01-crate-browser.html`
- `prototypes/02-performance-deck.html`
- `prototypes/03-ai-sound-lab.html`
