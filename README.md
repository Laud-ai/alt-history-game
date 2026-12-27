# Alt-History Game

Lag-free HOI4-style alternate-history narrative sandbox. Every country runs focus and decision trees in code. There is no division or economy micro, and no live LLM turn loop.

## Milestone 1

- Standardized country-module and scenario JSON schemas, plus a runtime validator.
- Headless simultaneous narrative tick engine with a seeded Mulberry32 PRNG.
- Vite + React scaffold, ready for the interactive map in Milestone 2.

## Commands

```bash
npm test
npm run dev
npm run build
```

Design notes from Tiago's logs: `docs/design-notes.md`.
