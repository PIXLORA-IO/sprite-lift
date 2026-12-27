# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.1.0] - 2026-12-27

### Added

- Alpha-aware background detection: pixels with alpha below `TRANSPARENT_ALPHA_THRESHOLD` (`128`) are always background. A canvas that is at least half transparent, or partially transparent without a dominant opaque color, is treated as transparency-backed and masks only transparent pixels.
- Transparency-backed canvases skip enclosed pocket removal so opaque sprite pixels are never punched out, in both the flat-sheet and scene pipelines.
- New exports: `isTransparentCanvas`, `isTransparencyBackedBackground`, `TRANSPARENT_ALPHA_THRESHOLD`, `readingOrder`, `centerY`, `OrderableItem`, `DEFAULT_CONTACT_CELL_SIZE`, and `DEFAULT_CONTACT_GAP`.
- CLI parity flags for every `ExtractOptions` tuning field: `--min-background-area`, `--line-length`, `--line-band-fraction`, `--pocket-tolerance`, `--pocket-average-tolerance`, `--pocket-min-area`, `--pocket-min-side`, `--pocket-min-fill`, `--pocket-max-aspect`, `--satellite-ratio`, `--satellite-bbox-gap`, and `--satellite-pixel-distance`.
- Contact sheet layout flags: `--contact-columns`, `--contact-cell-size`, and `--contact-gap`.
- Tests covering alpha thresholds, transparency-backed sheets (library and CLI), scene-mode transparency, helper validation, `readingOrder`, CLI tuning flags, contact sheet layout flags, and invalid option handling.

### Changed

- `floodBackground` treats transparent pixels as background: a transparent border pixel always seeds, a transparent neighbor always joins, the flood never crosses from transparent to opaque by color, and enclosed transparent pixels are marked background after the flood.
- `extractScene` validates its inputs and resolves a normalized copy of the supplied options instead of using the caller's object directly.
- `groupComponents` builds single-component clusters once for `bbox`/`gap` grouping, avoiding repeated re-clustering in the pair sweep.
- `sprite-lift` CLI option defaults are derived from `DEFAULT_EXTRACT_OPTIONS` so `--help` stays in sync with the library.
- CLI numeric flags validate their input and report the expected range instead of accepting invalid values.
- Package description and keywords now mention scene segmentation and transparent PNG output.

### Fixed

- Public helpers validate image, mask, option, and numeric arguments (`TypeError` / `RangeError` with descriptive messages) instead of silently producing corrupt output.
- `groupComponents` validates its options even when the component list is empty.
- Transparent margins around an opaque flat sheet are included in the background mask instead of being treated as foreground.
- `--satellite-ratio` help text now correctly describes an area ratio.

## [1.0.0] - 2026-12-26

### Added

- Initial public release: flat-sheet extraction pipeline (background, grid/frame line, text/rule/fragment/frame filtering, enclosed pocket removal, satellite/bbox/gap grouping, reading-order cutouts), automatic scene mode, QA overlay, contact sheet, JSON manifest, batch/glob CLI, and ESM/CJS/TypeScript library API.

[Unreleased]: https://github.com/PIXLORA-IO/sprite-lift/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/PIXLORA-IO/sprite-lift/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/PIXLORA-IO/sprite-lift/releases/tag/v1.0.0
