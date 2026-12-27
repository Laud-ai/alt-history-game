# Alt-History Game

Lag-free HOI4-style alternate-history narrative sandbox. Every country runs focus and decision trees at the same time in code. There is no division or economy micro, and no live LLM turn loop. AI is only for offline compilation of HOI4 Clausewitz scripts into the modular JSON schema.

## Quickstart

```bash
npm install
npm run dev
npm test
npm run build
```

The dev server stays local. This project is not deployed.

## Core features

- Great Fracture 2025 scenario with 12 countries: USA, CHN, DEU, RUS, FRA, PRT, POL, ITA, BEL, MEX, GBR, and BRA.
- Four map modes: Political, Ideology, Factions, and Wars.
- Focus Tree Viewer with wrapped titles, scrolling, Fit, and Expand.
- Modules / Setup swapper and stacker, including cross-country swaps and bonus modules.
- Randomize World, using the seeded PRNG.
- JSON import and export for scenarios and country modules.
- In-browser HOI4 Clausewitz import, with a sample script, preview, and Load into Game.
- Save Run, Load Run, Quick Save, and Quick Load.
- Timeline scrubber, Viewing History, Return to Live, and Branch from Here.

## Offline HOI4 compiler

```bash
npm run parse:hoi4 -- --tag USA --id sample-usa --name "Sample USA" \
  --focus tests/fixtures/sample_hoi4_focus.txt \
  --events tests/fixtures/sample_hoi4_events.txt \
  --decisions tests/fixtures/sample_hoi4_decisions.txt \
  --loc tests/fixtures/sample_l_english.yml \
  --out /tmp/sample-usa-bundle.json
```

Flags:

- `--tag` target country tag
- `--id` module id
- `--name` module name
- `--focus` focus tree file, repeatable
- `--events` event file, repeatable
- `--decisions` decision file, repeatable
- `--loc` localization `.yml`, repeatable
- `--out` output bundle path
- `--dir` mod folder, scanning `common/national_focus`, `events`, `common/decisions`, and `localisation`

The bundle contains a skeleton country module, raw Clausewitz snippets, stats, and warnings.

Design notes: `docs/design-notes.md`.
