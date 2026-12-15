# Stillpond Agent Guide

Preserve the quiet pond, procedural fish motion, pixel-art scale, `src/i18n/` (EN/ZH-CN), and `LICENSE`/`NOTICE`.

## Architecture & Invariants
- React creates and disposes `src/pond-runtime.ts`. Keep the CPU school alive across context loss. In `src/settings/effects.ts`, resolve the current nullable GPU renderer on each call. Dispose subscriptions, frames and listeners.
- Hidden pages pause and resume without catch-up. Resize world, renderer, and pointer mapping together (logical short edge `270px`, internal DPR `1`). Physical iOS/Android acceptance requires real devices.
- `src/settings/store.ts` owns live settings, sparse overrides, weather, and undo; extend via `src/settings/definition.ts`. Keep koi-family order and v1/v2 compatibility in `src/settings/persistence.ts` (flushes on `pagehide`). Access `localStorage` existence + read/write/remove inside the same `try` (getter can throw `SecurityError`); denied/full storage must keep defaults/session usable.
- Optional species live in `src/species-art.ts` with default count `0` (default pond stays byte-identical). Large/medium fish reuse `Koi` agents + `membranePoint` (`src/fish-spine.ts`); small species are color-only Medaka via `TinyFishRenderer` (see `docs/how-it-works.md`, inspect frame-by-frame against koi).
- `project.config.json` is metadata source of truth — keep `storagePrefix` stable on rebrands; lazy-load only the detailed editor.

- After editing `project.config.json`, run `npm run sync:project`. Preview uses the site subpath.
- For runtime/settings changes: build, run `npm run test:browser` (owns preview), and verify real WebGL2 context-loss/restore + reload persistence + visibility pause/dispose (software WebGL/unit tests alone do not prove hardware GPU recovery).
- Fork rule: derive `gh --repo` from `origin` (never auto-select `upstream`). Confirm deployed SHA, `build-info.json`, and asset bytes after authorized release.
