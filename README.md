<p align="center">
  <img src="assets/logo.svg" alt="sprite-lift" width="560" />
</p>

<h3 align="center">Lift every sprite off an illustrated asset sheet.</h3>

<p align="center">
  An open-source CLI and TypeScript library from <a href="https://pixlora.io.vn">PIXLORA</a>.<br />
  Turn a decorated game asset sheet or a full game-scene screenshot into clean, transparent PNG cutouts — automatic background, grid line, frame, label, pocket, and scene segmentation in one offline pass.<br />
  Pure JavaScript. Zero native dependencies. No external AI APIs.
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3b82f6?style=flat&labelColor=30363d" alt="License: MIT" /></a>
  <a href="https://www.npmjs.com/package/sprite-lift"><img src="https://img.shields.io/npm/v/sprite-lift?style=flat&labelColor=30363d" alt="npm: sprite-lift" /></a>
  <a href="https://nodejs.org"><img src="https://img.shields.io/badge/node-%3E%3D18-3fb950?style=flat&labelColor=30363d" alt="Node.js >= 18" /></a>
  <a href="package.json"><img src="https://img.shields.io/badge/dependencies-2-8b5cf6?style=flat&labelColor=30363d" alt="Dependencies: 2" /></a>
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#demo">Demo</a> ·
  <a href="#features">Features</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#cli-reference">CLI reference</a> ·
  <a href="#library-usage">Library API</a> ·
  <a href="#contributing">Contributing</a>
</p>

---

## Install

Requires **Node.js 18 or newer**.

```bash
# Run the CLI without installing
npx sprite-lift --help

# Or install it globally
npm install -g sprite-lift

# Use it as a library in your project
npm install sprite-lift
```

## Quick start

Extract every sprite from a decorated asset sheet:

```bash
npx sprite-lift sheet.png
# writes ./sheet-sprites/ next to the input: sprite-001.png, sprite-002.png, ..., manifest.json
```

With a custom output folder, a QA overlay, and a contact sheet:

```bash
npx sprite-lift sheet.png -o ./sprites --overlay --contact-sheet
```

> Quote hex colors (for example `"#a9bac2"`): in Bash, PowerShell, and many shells an unquoted `#` starts a comment.

More examples:

```bash
# Explicit background color, keep tiny props, custom filename prefix
npx sprite-lift sheet.png -o ./hero --background "#a9bac2" --min-area 40 --prefix hero

# Keep every component separate instead of merging satellites, with no padding
npx sprite-lift sheet.png -o ./parts --group none --padding 0

# Disable individual cleanup stages
npx sprite-lift sheet.png -o ./raw --no-lines --no-text --no-pockets

# Batch extract a folder or glob (globs are expanded internally on every OS, including Windows)
npx sprite-lift "./sheets/*.png" -o ./out --overlay --contact-sheet --json

# Segment a full game scene into object cutouts (scene mode turns on automatically)
npx sprite-lift scene.png -o ./scene-objects --overlay --contact-sheet

# Force scene mode on any image, or disable it to always treat inputs as flat sheets
npx sprite-lift screenshot.png -o ./objects --scene
npx sprite-lift sheet.png -o ./sprites --no-scene

# Use it from Node.js
node -e "const { extractSprites, readPngFile, writePngFile } = require('sprite-lift'); const r = extractSprites(readPngFile('sheet.png')); for (const s of r.sprites) writePngFile('out/' + s.name + '.png', s.image);"
```

## Demo

The 1868×1401 reference asset sheet (`assets/demo-sheet.png`) — a decorated "GAME COMPONENTS & ASSET SHEET" with an outer slate margin, a slate frame, panel divider, title banners, tiny fragments, 40 enclosed background pockets, and several sprites split into detached fragments — extracted with default options:

| Input sheet · 1868×1401 | QA overlay · 1868×1401 | Contact sheet · 2088×2088 |
| :---: | :---: | :---: |
| <img src="assets/demo-sheet.png" alt="Decorated reference asset sheet with background, frame, dividers, labels, and sprites" width="250" /> | <img src="assets/demo-overlay.png" alt="QA overlay: magenta background and lines, amber dropped chrome, cyan pockets, untouched kept sprites" width="250" /> | <img src="assets/demo-contact-sheet.png" alt="Contact sheet with 91 extracted sprites on dark cells" width="250" /> |

- `91` sprites in reading order, from `256` raw foreground components / `97` kept components.
- `159` components dropped automatically: `61` text bands, `1` rule, `94` tiny fragments, `3` frame ornaments.
- `40` enclosed background pockets removed (`5,561` transparent pixels punched out).
- `4` multi-part sprites assembled from satellites (`sprite-004` ×3 parts, `sprite-006` ×3, `sprite-073` ×2, `sprite-076` ×2).
- Auto-detected palette: inner background `#a9bac2`, outer margin `#7c8c9c` — no `--background` flag needed.

Overlay legend: **magenta** = background, outer margin, grid lines, and decorative frame; **amber** = dropped chrome (text bands, rules, tiny fragments, frame ornaments); **cyan** = removed enclosed pockets; **source pixels** = kept sprites.

The demo sheet stays on the flat-sheet pipeline: its largest foreground component covers well under the 30% auto-trigger share, so scene mode never interferes with decorated sheets.

## Features

- **Scene mode** — detects a full game-scene screenshot automatically (largest foreground component covers at least 30% of the frame), grows the gradient background from the border through smooth colors, keeps detached islands whole, and decomposes dense-detail regions of the main scene into object cutouts. Force with `--scene`, disable with `--no-scene`, or set `scene` in the library.
- **Automatic background detection** — finds the flat inner sheet color (dominant 5-bit bucket + median refinement) and the outer margin color, or lets you force `--background <hex>`.
- **Transparent canvas support** — pixels with alpha below 128 are always background. Sheets that are mostly transparent, or transparent with no dominant opaque color, are treated as transparency-backed: cutouts keep every opaque sprite pixel untouched, and pocket removal is skipped so art on a transparent PNG passes through cleanly.
- **Grid, divider, and frame removal** — finds thin slate lines with morphological openings and band-scoped growth, then removes them before component labeling.
- **Text, label, and rule filtering** — clusters bright short components into text bands, drops everything inside the expanded band (including label pills), and removes thin bright rules.
- **Tiny fragment and frame ornament cleanup** — drops components below `--min-area` and small ornaments near the detected frame bands.
- **Pocket removal** — punches out enclosed background-colored holes (ring centers, gaps, ladder rungs) with a mean-distance guard so deliberate pale highlights survive; skipped on transparency-backed canvases.
- **Satellite grouping** — merges small nearby fragments into their parent sprite with iterative pixel-distance passes; also supports `bbox`, `gap`, and `none`.
- **Reading-order cutouts** — rows are clustered by visual center, then sorted left to right; every sprite is cut to a tight bounding box with transparent padding and binary alpha.
- **QA overlay** — an opaque, color-coded map of every background, line, dropped, pocket, and kept pixel.
- **Contact sheet** — all cutouts centered on dark cells, shown at native size when they fit or downscaled with an alpha-aware box filter.
- **JSON manifest** — source geometry, background colors, resolved settings, full statistics, and every sprite rectangle and part count.
- **Batch & glob inputs** — directories and built-in glob expansion (`*`, `?`, `**`) that behaves identically on Windows, macOS, and Linux.
- **Scriptable** — stable exit codes and `--json` summaries for CI pipelines.
- **Portable** — strict TypeScript, ESM + CommonJS + `.d.ts`, deterministic output, and only two runtime dependencies (`pngjs` and `commander`).

## How it works

```text
sheet.png ─▶ background ─▶ lines/frame ─▶ components ─▶ text/rule/small/frame filter ─▶ pockets ─▶ grouping ─▶ reading order ─▶ cutouts + manifest + overlay
scene.png ─▶ smooth border flood ─▶ islands ─▶ detail-density saliency ─▶ close/hole-fill/label ─▶ reading order ─▶ cutouts + manifest + overlay
```

### Pipeline order

`extractSprites` picks a pipeline for each image:

- `scene: "off"` always runs the flat-sheet pipeline.
- `scene: "force"` always runs scene mode.
- `scene: "auto"` (default) runs the flat-sheet stages through component labeling, then switches to scene mode when the largest labeled foreground component covers at least `SCENE_AUTO_TRIGGER_SHARE` (`0.3`) of the frame. Decorated asset sheets stay on the flat-sheet path; full scene screenshots route to scene mode.

**Flat-sheet pipeline** (the default for decorated sheets):

1. **Detect background** — `detectBackground` finds the inner sheet background and outer margin (or applies an explicit `background` color). Transparent pixels (alpha below 128) are always background; transparency-backed canvases mask only transparent pixels.
2. **Detect lines** — `detectLines` finds grid lines, panel separators, and the decorative frame. They are added to the background mask unless `removeLines` is `false`.
3. **Label components** — `labelComponents` labels the remaining foreground with 8-connectivity; `computeHsvPlanes` and `computeBrightFractions` measure text-likeness.
4. **Filter chrome** — `filterComponents` drops text bands, thin rules, tiny fragments, frame ornaments, and image-edge artifacts.
5. **Remove pockets** — `findPockets` punches out enclosed background-colored holes from kept components unless `removePockets` is `false`.
6. **Group components** — `groupComponents` merges satellite fragments (or boxes by overlap/gap) into sprite objects.
7. **Order and cut** — sprites are ordered in reading order, cut to padded binary-alpha RGBA images, named `<prefix>-001`, ...; `renderOverlay` renders the QA overlay.

**Scene pipeline** (full scenes): see [Scene mode](#scene-mode) below.

The input `RgbaImage` is never mutated. Every stage is exported so you can assemble your own pipeline.

### Background detection

- **Inner background:** counts 5-bit RGB buckets in the central 92% of the sheet (`4%..96%` on each axis), takes the dominant bucket center, computes the median color of pixels within ±14 per channel of it, then refines to the median of all pixels within `innerTolerance` (default `26`) Euclidean RGB distance. Pixels within tolerance form 8-connected components; only components of at least `minBackgroundArea` pixels (default `300`) become background, so small enclosed pockets stay in the foreground for step 5.
- **Outer margin:** counts border-ring colors, takes the dominant quantized bucket center, and marks border-connected 8-connected components within `outerTolerance` (default `28`).
- **Transparent pixels:** any pixel with alpha below `TRANSPARENT_ALPHA_THRESHOLD` (`128`) is background. A canvas that is at least half transparent, or that has transparent pixels without a dominant opaque color (the dominant 5-bit inner bucket covers less than half of the opaque inner pixels), is *transparency-backed*: `isTransparentCanvas` / `isTransparencyBackedBackground` report it, the background mask contains only transparent pixels, the reported inner/outer colors are the median transparent pixel color (`#000000` when none), and pocket removal is skipped so opaque pixels are never altered. A flat sheet with a transparent margin around an opaque background still uses opaque detection; the transparent margin simply joins the background mask.
- **Explicit background:** passing `background` (hex string or `{ r, g, b }`) skips auto-detection: both inner and outer report the given color, and every pixel within `innerTolerance` becomes background (transparent pixels stay background too).

### Grid lines and decorative frame

- Candidate line pixels (outside the background) satisfy a narrow blue-grey HSV window: `H 92–112`, `S 18–105`, `V 105–186` on OpenCV's 8-bit scale (`H 0–179`).
- Vertical and horizontal 1×`lineLength` openings (`lineLength` default `41`) keep long runs. Columns and rows where enough pixels survive (`lineBandFraction` default `0.2` of the image dimension) become line bands; bands touching the outer 6% of either axis are recorded as frame bands.
- Inside each band (±3 px), a wider slate mask (`H 90–113`, `S 12–115`, `V 125–192`, with `g - r ∈ [-2, 32]` and `b - r ∈ [-2, 52]`) is flood-grown from long-run cores or dilated background pixels, catching antialiased edges and short connectors.
- The result is dilated by 3×3 with background pixels excluded. Long-run cores are always included, even if the band fraction is raised.

### Component filtering

Bright fraction (`bf`) is the share of component pixels with `V >= 185` and `S <= 85`.

1. **Text bands:** candidates have `bf >= 0.12`, `height <= 6%` of image height, and `area >= 20`. Candidates are clustered by vertical center into lines. A line becomes a text band when it contains a word-like component (`width / height >= 2.6`, `bf >= 0.25`, `area >= 200`, `height <= 5.5%` of image height). Every component wholly inside the band expanded by 28 px horizontally and 8 px vertically is dropped — including pill/banner backgrounds.
2. **Rules and small fragments:** a component is a `rule` when `minSide <= 6`, `maxSide >= 12`, `bf >= 0.15`, and `area < 400`; otherwise `area < minArea` (default `80`) is dropped as `small`.
3. **Frame ornaments and edges:** a component within 18 px of a detected frame band and smaller than `2500` px is dropped as `frame`. Any component touching the first/last two rows or columns of the image is always dropped as `edge` (edge wins over every other reason).

### Enclosed pockets

Within kept components, pixels within `pocketTolerance` (default `22`) of the inner background that do not touch the dilated background form 8-connected candidates. A candidate is removed as a pocket when:

- `area >= pocketMinArea` (`24`) and `min(width, height) >= pocketMinSide` (`5`)
- `width / height <= pocketMaxAspect` (`4`) and `area / (width * height) >= pocketMinFill` (`0.4`)
- mean RGB distance to the inner background center `<= pocketAverageTolerance` (`14.5`) — this guard keeps pale highlights from being punched out.

### Grouping modes

| Mode | Behavior |
| --- | --- |
| `satellite` (default) | Iteratively merges a smaller cluster into a larger cluster when `smallArea / bigArea <= satelliteRatio` (`0.25`), both bounding-box gaps are `<= satelliteBboxGap` (`2`), and the nearest pixel pair is within `satellitePixelDistance` (`5`). Passes repeat until stable, so chains of fragments can join through a merged cluster. |
| `bbox` | Merges components whose bounding boxes strictly overlap (`gx < 0` and `gy < 0`). Touching boxes do not merge. |
| `gap` | Merges components whose bounding-box gaps are both `<= groupGap` (default `0`, which merges touching boxes). |
| `none` | Keeps every component as its own sprite. |

Group members are sorted by descending area (ties by ascending id); groups are sorted by the id of their dominant (largest-area) member, descending, before reading order is applied.

### Scene mode

Scene mode targets full game-scene screenshots, where the background is a smooth gradient and scenery overlaps into one giant foreground component. Results report `info.mode = "scene"` and manifests record `"mode": "scene"`.

1. **Smooth background flood** — `floodBackground` starts from every border pixel (or only border pixels within `innerTolerance` of the explicit `background` color, when one is set) and runs a 4-connected flood. A neighbor joins the background when its RGB distance to the adjacent background pixel is at most `10` (per-step tolerance), so gradual sky and ground gradients are absorbed while hard edges stop the flood. Transparent pixels (alpha below 128) are always background: a transparent border pixel always seeds, a transparent neighbor always joins, the flood never crosses from transparent to opaque by color, and enclosed transparent areas are marked background after the flood. Auto-detected background info is the median color of flooded background pixels (inner) and of the border ring (outer).
2. **Islands** — the remaining foreground is labeled with 8-connectivity. The largest component is the scene backdrop. Every other detached component with area `>= max(300, floor(pixels * 0.0005))` is kept whole as an island (HUD clusters, banners, clouds) and becomes a cutout unchanged; smaller fragments are dropped.
3. **Detail-density saliency** — inside the dominant scene component:
   - convert to grayscale (`0.299 R + 0.587 G + 0.114 B`) and Gaussian-blur (`sigma = 1`, radius `4`, reflect-101 borders);
   - apply a 7×7 ellipse grayscale closing (row half-widths `[0, 2, 3, 3, 3, 2, 0]`) and take the black-hat `closed - blurred`; pixels above `28` are ink-like outlines;
   - average outlines over a `41×41` box (`boxBlurMask`); pixels with density `> 0.10` become object seeds;
   - close seeds with a `9×9` binary square closing (radius `4`), fill holes (`fillHoles`), keep only pixels inside the scene component, and label 8-connected regions;
   - regions with area `>= max(800, floor(pixels * 0.0008))` become scene object cutouts.
4. **Backdrop** — scene-component pixels not claimed by any cutout are dropped; their count is `stats.backdropPixels` (always `0` for the flat-sheet pipeline).
5. **Outputs** — islands and scene objects are combined, re-labeled, ordered in reading order, and cut with the same binary-alpha padding as sheets (`parts: 1`, no pocket removal). `renderSceneOverlay` draws background magenta, kept pixels untouched, and the dropped backdrop amber.

Scene mode reports `linePixels: 0`, empty line/text bands, `pocketCount: 0`, and `multiPartObjects: 0`. `stats.rawComponents` is the foreground component count; `keptComponents` counts retained islands plus one when the dominant scene component produced scene objects; `droppedComponents` is the remainder (`droppedByReason.small`). Scene-only tuning uses fixed constants; `background`, `innerTolerance`, `padding`, `namePrefix`, and `scene` still apply, while sheet-only options (line/text/pocket removal, grouping, `minArea`) are ignored.

### Reading order, cutouts, and outputs

- **Reading order:** objects are sorted by vertical center, then clustered into visual rows (`|cy - rowCy| <= 0.55 * min(height, rowHeight)`, anchored to the first object of the row), then sorted left to right inside each row.
- **Cutouts:** each sprite is cropped to its object bounding box plus `padding` (default `2`) transparent pixels on every side. Opaque pixels keep their exact source RGB with alpha `255`; everything else is zeroed `(0, 0, 0, 0)` (binary alpha). Removed pockets are transparent. In scene mode the cutout follows the kept label mask, `parts` is always `1`, and pockets are not punched out.
- **Names:** `${namePrefix}-${NNN}` (default `sprite-001`), zero-padded to at least 3 digits (more for 1000+ sprites).
- **Overlay:** magenta `#ff00ff` for background, outer margin, grid lines, and frame; amber `#ffdc00` for dropped chrome (and the unclaimed backdrop in scene mode); cyan `#00c8ff` for removed pockets; kept sprite pixels stay untouched; alpha is always `255`.
- **Contact sheet:** cells are 200 px (`DEFAULT_CONTACT_CELL_SIZE`) with 8 px gutters (`DEFAULT_CONTACT_GAP`), gutter `#12161d`, cells `#1c222c`, default columns `ceil(sqrt(count))`. Sprites render at native size when they fit inside `cellSize - 2 * max(4, floor(cellSize * 0.06))` (176 px at defaults), otherwise they are downscaled with an alpha-aware area box filter.

## CLI reference

```text
Usage: sprite-lift [options] <inputs...>
```

Inputs may be PNG files, directories (all top-level `*.png` files inside are processed, non-recursively), or glob patterns (`*`, `?`, `**`). Glob and directory results are sorted naturally (case-insensitive, numeric-aware), and duplicate resolved paths are processed once.

### Options

| Option | Default | Description |
| --- | --- | --- |
| `-o, --output <dir>` | see below | Output directory. Required for multiple inputs. |
| `--prefix <name>` | `sprite` | Filename prefix for extracted sprites. Letters, digits, `_` and `-`, starting with a letter or digit. |
| `--background <hex>` | auto | Explicit background color (e.g. `"#a9bac2"`), skipping auto-detection; in scene mode it seeds the border flood. |
| `--scene` | auto | Force scene mode: segment a full game scene into object cutouts. |
| `--no-scene` | auto | Disable automatic scene mode and always use the flat-sheet pipeline. |
| `--inner-tolerance <n>` | `26` | Max RGB distance from the inner background center. |
| `--outer-tolerance <n>` | `28` | Max RGB distance from the outer margin center. |
| `--min-background-area <n>` | `300` | Keep the largest background candidate even below N pixels. |
| `--line-length <n>` | `41` | Minimum run length in pixels for grid line detection. |
| `--line-band-fraction <n>` | `0.2` | Share of rows/columns a line band must cover (`0..1`). |
| `--pocket-tolerance <n>` | `22` | Max RGB distance from the background for pocket pixels. |
| `--pocket-average-tolerance <n>` | `14.5` | Max mean RGB distance from the background for a pocket. |
| `--pocket-min-area <n>` | `24` | Minimum area in pixels of an enclosed pocket to remove. |
| `--pocket-min-side <n>` | `5` | Minimum width and height in pixels of a pocket to remove. |
| `--pocket-min-fill <n>` | `0.4` | Minimum fill ratio of a pocket bounding box (`0..1`). |
| `--pocket-max-aspect <n>` | `4` | Maximum width/height aspect ratio of a pocket. |
| `--min-area <n>` | `80` | Drop foreground components smaller than N pixels. |
| `--group <mode>` | `satellite` | Grouping mode: `satellite`, `bbox`, `gap`, or `none`. |
| `--group-gap <n>` | `0` | Max bounding-box gap for `--group gap`. |
| `--satellite-ratio <n>` | `0.25` | Max satellite area ratio relative to its parent (`0..1`). |
| `--satellite-bbox-gap <n>` | `2` | Max bounding-box gap in pixels between a satellite and its parent. |
| `--satellite-pixel-distance <n>` | `5` | Max nearest-pixel distance between a satellite and its parent. |
| `--padding <n>` | `2` | Transparent padding around each cutout in pixels. |
| `--no-lines` | off | Keep grid lines, panel separators, and the decorative frame. |
| `--no-text` | off | Keep title banners, label pills, text, and thin rules. |
| `--no-pockets` | off | Keep enclosed background-colored pockets. |
| `--overlay` | off | Write `overlay.png` (QA map of every removed pixel). |
| `--contact-sheet` | off | Write `contact-sheet.png` with all cutouts on dark cells. |
| `--contact-columns <n>` | `ceil(sqrt(count))` | Number of columns in the contact sheet. |
| `--contact-cell-size <n>` | `200` | Square cell size of the contact sheet in pixels. |
| `--contact-gap <n>` | `8` | Gutter between contact sheet cells in pixels. |
| `--no-manifest` | off | Skip writing `manifest.json`. |
| `--json` | off | Print a machine-readable JSON summary to stdout instead of human-readable log lines. |
| `-V, --version` | — | Print the version number. |
| `-h, --help` | — | Print help. |

Every `ExtractOptions` field has a matching CLI flag. Numeric flags reject non-numeric, negative, or out-of-range values (for example `--pocket-min-fill 1.5` or `--line-length 0`) with a clear error instead of silently clamping.

### Output behavior

**Single input** (one PNG file after input resolution)

- Without `-o`: writes `<input-dir>/<base>-sprites/`.
- With `-o <dir>`: writes directly into `<dir>` (no `-sprites` suffix).
- Output must be a directory: an existing file or a path ending in `.png` is rejected.

**Batch input** (directory, glob, or several files resolving to more than one PNG)

- Requires `-o <dir>`; writes each input to `<dir>/<base>-sprites/`.
- Fails fast if multiple inputs map to the same output directory name.
- A single input that resolves from repeated matching paths is not treated as a batch.

**Files written into each output directory**

- `<prefix>-<NNN>.png` — one transparent PNG per sprite.
- `manifest.json` — unless `--no-manifest`.
- `overlay.png` — with `--overlay`.
- `contact-sheet.png` — with `--contact-sheet`.

**Human-readable logs** (stdout, unless `--json`):

```text
sheet.png -> sheet-sprites: 4 sprites (300x200, background #a9bac2, 9 raw / 5 kept components, 1 pocket removed)
scene.png -> scene-objects: 25 sprites (1904x1071, background #70c4f6, scene mode, 831 raw components, 650240 backdrop pixels)
Wrote sheet-sprites/manifest.json
Wrote sheet-sprites/overlay.png (QA overlay)
Wrote sheet-sprites/contact-sheet.png (contact sheet)
```

**Exit codes and errors**

- Exit code `0` on success, `1` on failure.
- Human-readable errors go to stderr as `sprite-lift: error: <message>`.
- With `--json`, runtime errors are printed to stdout as `{ "ok": false, "error": "<message>" }`; Commander option syntax errors still go to stderr.

### JSON manifest

`manifest.json` records everything needed to place the cutouts back onto the sheet:

```json
{
  "generator": { "name": "sprite-lift", "version": "1.1.0" },
  "source": { "file": "sheet.png", "width": 300, "height": 200 },
  "background": { "inner": "#a9bac2", "outer": "#7c8c9c", "explicit": false },
  "mode": "sheet",
  "settings": {
    "background": null,
    "innerTolerance": 26,
    "outerTolerance": 28,
    "minBackgroundArea": 300,
    "lineLength": 41,
    "lineBandFraction": 0.2,
    "removeLines": true,
    "removeText": true,
    "removePockets": true,
    "pocketTolerance": 22,
    "pocketAverageTolerance": 14.5,
    "pocketMinArea": 24,
    "pocketMinSide": 5,
    "pocketMinFill": 0.4,
    "pocketMaxAspect": 4,
    "minArea": 80,
    "group": "satellite",
    "groupGap": 0,
    "satelliteRatio": 0.25,
    "satelliteBboxGap": 2,
    "satellitePixelDistance": 5,
    "padding": 2,
    "namePrefix": "sprite",
    "scene": "auto"
  },
  "stats": {
    "backgroundPixels": 53983,
    "linePixels": 2160,
    "rawComponents": 9,
    "keptComponents": 5,
    "droppedComponents": 4,
    "droppedByReason": { "textBand": 1, "rule": 1, "small": 1, "frame": 1, "edge": 0 },
    "pocketCount": 1,
    "pocketPixels": 196,
    "objectCount": 4,
    "multiPartObjects": 1,
    "verticalLineBands": [{ "start": 14, "end": 15 }, { "start": 148, "end": 149 }, { "start": 284, "end": 285 }],
    "horizontalLineBands": [{ "start": 8, "end": 9 }, { "start": 190, "end": 191 }],
    "textBands": [{ "x": 12, "y": 16, "width": 136, "height": 24 }],
    "backdropPixels": 0
  },
  "count": 4,
  "sprites": [
    {
      "name": "sprite-001",
      "file": "sprite-001.png",
      "x": 40,
      "y": 58,
      "width": 40,
      "height": 32,
      "paddedWidth": 44,
      "paddedHeight": 36,
      "area": 1280,
      "parts": 1
    }
  ]
}
```

- `mode` is the pipeline that produced the result: `"sheet"` or `"scene"`.
- `background.explicit` is `true` when `--background` was supplied; `settings.background` then stores the normalized hex color, otherwise `null`. In scene mode, explicit background colors are reported as both `inner` and `outer`.
- `x`, `y`, `width`, `height` are the tight object rectangle in source-sheet coordinates (before padding).
- `paddedWidth` / `paddedHeight` are the written PNG dimensions.
- `area` is the number of opaque pixels in the cutout after pocket removal; it can be smaller than `width * height` for rings and multi-part sprites.
- `parts` is the number of source components merged into the sprite (`1` in scene mode).
- `stats.droppedByReason` counts `textBand`, `rule`, `small`, `frame`, and `edge` components; `stats.pocketPixels` is the total transparent area punched out by pockets; `stats.backdropPixels` is the foreground area left unclaimed in scene mode (`0` for sheets).
- `settings.scene` echoes the resolved scene mode: `"auto"`, `"off"`, or `"force"`.

### JSON summaries

With `--json`, stdout contains only JSON:

```json
{
  "ok": true,
  "command": "extract",
  "outputs": [
    {
      "input": "/abs/path/sheet.png",
      "outputDir": "/abs/path/out",
      "manifest": "/abs/path/out/manifest.json",
      "overlay": "/abs/path/out/overlay.png",
      "contactSheet": null,
      "width": 300,
      "height": 200,
      "background": { "inner": "#a9bac2", "outer": "#7c8c9c", "explicit": false },
      "mode": "sheet",
      "count": 4,
      "stats": { "rawComponents": 9, "keptComponents": 5, "objectCount": 4 },
      "sprites": [
        {
          "name": "sprite-001",
          "file": "/abs/path/out/sprite-001.png",
          "x": 40,
          "y": 58,
          "width": 40,
          "height": 32,
          "paddedWidth": 44,
          "paddedHeight": 36,
          "area": 1280,
          "parts": 1
        }
      ]
    }
  ]
}
```

All paths in a summary are absolute (`manifest`, `overlay`, `contactSheet` are `null` when not written or skipped). `mode` mirrors the manifest (`"sheet"` or `"scene"`). `stats` in the summary is the full `ExtractStats` object; it is abbreviated above for readability.

## Library usage

`sprite-lift` ships ESM, CommonJS, and TypeScript declarations.

### TypeScript / ESM: full pipeline

```ts
import {
  buildContactSheet,
  extractSprites,
  readPngFile,
  writePngFile,
} from 'sprite-lift';

const sheet = readPngFile('sheet.png');

const { sprites, info, overlay } = extractSprites(sheet, {
  padding: 2,          // transparent padding around each cutout
  group: 'satellite',  // or 'bbox', 'gap', 'none'
  minArea: 80,         // drop foreground components smaller than N pixels
  scene: 'auto',       // or 'off' for sheets only, 'force' for scene mode
});

for (const sprite of sprites) {
  writePngFile(`out/${sprite.name}.png`, sprite.image);
  console.log(sprite.name, sprite.x, sprite.y, sprite.width, sprite.height, sprite.parts);
}

writePngFile('out/overlay.png', overlay);
writePngFile('out/contact-sheet.png', buildContactSheet(sprites));
console.log(info.mode, info.stats, info.background);
```

### Scene mode example

```ts
import { extractSprites, readPngFile, writePngFile } from 'sprite-lift';

const scene = readPngFile('scene.png');
const { sprites, info, overlay } = extractSprites(scene); // scene: 'auto'
if (info.mode === 'scene') {
  console.log(sprites.length, 'objects,', info.stats.backdropPixels, 'backdrop pixels');
}
writePngFile('overlay.png', overlay);
for (const sprite of sprites) writePngFile(`out/${sprite.name}.png`, sprite.image);
```

### CommonJS

```js
const { extractSprites, readPngFile, writePngFile } = require('sprite-lift');

const sheet = readPngFile('sheet.png');
const { sprites } = extractSprites(sheet, { background: '#a9bac2', namePrefix: 'hero' });
for (const sprite of sprites) writePngFile(`out/${sprite.name}.png`, sprite.image);
```

### Step-by-step with individual stages

Every stage is exported, so you can inspect or customize the pipeline:

```ts
import {
  buildContactSheet,
  detectBackground,
  detectLines,
  extractSprites,
  formatHexColor,
  readPngFile,
  writePngFile,
} from 'sprite-lift';

const sheet = readPngFile('sheet.png');

// Inspect the detected colors and line bands before running the pipeline.
const background = detectBackground(sheet);
console.log('inner', formatHexColor(background.inner), 'outer', formatHexColor(background.outer));

const lines = detectLines(sheet, background);
console.log('vertical bands', lines.vBands, 'horizontal bands', lines.hBands);

// Run the full pipeline and write the outputs yourself.
const result = extractSprites(sheet, {
  removeLines: true,
  removeText: true,
  removePockets: true,
});

writePngFile('overlay.png', result.overlay);
writePngFile('contact-sheet.png', buildContactSheet(result.sprites));
```

### Contact sheet options

```ts
import { buildContactSheet, readPngFile, writePngFile } from 'sprite-lift';

const sprite = readPngFile('sprite-001.png'); // or an extracted sprite image

const contact = buildContactSheet([{ image: sprite }], {
  columns: 4,             // default ceil(sqrt(count))
  cellSize: 200,          // square cell size, default 200
  gap: 8,                 // gutter around and between cells, default 8
  background: '#12161d',  // gutter color
  cellBackground: '#1c222c', // cell color
});

writePngFile('contact-sheet.png', contact);
```

### Option reference (`ExtractOptions`)

| Option | Default | Description |
| --- | --- | --- |
| `background` | auto | Explicit background color: `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa` (alpha ignored; leading `#` optional), or `{ r, g, b }`. In scene mode it seeds the border flood. |
| `innerTolerance` | `26` | Max RGB distance from the inner background center. |
| `outerTolerance` | `28` | Max RGB distance from the outer margin center. |
| `minBackgroundArea` | `300` | Background components smaller than this are ignored. |
| `lineLength` | `41` | Minimum run length for grid/frame line detection. |
| `lineBandFraction` | `0.2` | Fraction of columns/rows a line band must cover. |
| `removeLines` | `true` | Remove grid lines, separators, and the frame. |
| `removeText` | `true` | Remove title banners, label pills, text, and thin rules. |
| `removePockets` | `true` | Remove enclosed background-colored pockets. |
| `pocketTolerance` | `22` | Max RGB distance from the inner background for pocket candidates. |
| `pocketAverageTolerance` | `14.5` | Max mean RGB distance of a kept pocket. |
| `pocketMinArea` | `24` | Minimum pocket area. |
| `pocketMinSide` | `5` | Minimum pocket width/height. |
| `pocketMinFill` | `0.4` | Minimum pocket area / bounding-box area. |
| `pocketMaxAspect` | `4` | Maximum pocket width / height. |
| `minArea` | `80` | Drop components smaller than this many pixels. |
| `group` | `satellite` | Grouping mode: `satellite`, `bbox`, `gap`, or `none`. |
| `groupGap` | `0` | Max bounding-box gap for `gap` grouping. |
| `satelliteRatio` | `0.25` | Max area ratio (small / big) for satellite grouping. |
| `satelliteBboxGap` | `2` | Max bounding-box gap for satellite grouping. |
| `satellitePixelDistance` | `5` | Max pixel-to-pixel distance for satellite grouping. |
| `padding` | `2` | Transparent padding around each cutout. |
| `namePrefix` | `sprite` | Filename prefix for extracted sprites. |
| `scene` | `auto` | Scene segmentation mode: `auto` (switch when one foreground component covers at least 30% of the frame), `off` (flat-sheet only), or `force` (always scene mode). |

## API reference

### Pipeline

| Export | Description |
| --- | --- |
| `extractSprites(image, options?)` | Full extraction pipeline; returns `{ sprites, info, overlay }` without mutating the input. |
| `resolveExtractOptions(options?, defaults?)` | Validates and resolves `ExtractOptions` into `ResolvedExtractOptions`. |
| `DEFAULT_EXTRACT_OPTIONS` | Frozen default `ResolvedExtractOptions`. |
| `GROUP_MODES` | `['satellite', 'bbox', 'gap', 'none']`. |
| `SCENE_MODES` | `['auto', 'off', 'force']`. |

### Detection and components

| Export | Description |
| --- | --- |
| `detectBackground(image, options?)` | Returns `{ inner, outer, explicit, mask }`. Options: `background`, `innerTolerance`, `outerTolerance`, `minBackgroundArea`. |
| `isTransparentCanvas(image)` | Returns true when at least half of the image pixels are transparent (alpha below 128). |
| `isTransparencyBackedBackground(image, mask)` | Returns true when the image has transparent pixels and the background mask covers no opaque pixel. |
| `detectLines(image, background, options?)` | Returns `{ mask, vBands, hBands, frameVBands, frameHBands }`. Options: `lineLength`, `lineBandFraction`. |
| `labelComponents(mask, width, height, options?)` | Connected-component labeling with `connectivity: 4 \| 8`; returns `{ width, height, count, labels, stats }`. |
| `dilateMask(mask, width, height)` | 3×3 binary dilation clipped to the image. |
| `filterComponents(components, options)` | Classifies text bands, rules, small fragments, frame ornaments, and edge artifacts; returns `{ drops, textBands }`. |
| `computeBrightFractions(planes, labels, stats)` | Bright/desaturated pixel fraction per component. |
| `dropReasonKey(reason)` | Maps a `DropReason` to its `DroppedCounts` key. |
| `findPockets(image, labels, drops, bg2, innerCenter, options)` | Returns `{ mask, count, pixels }` for enclosed background pockets. |
| `groupComponents(components, options)` | Groups components into `ComponentGroup[]` with `satellite`, `bbox`, `gap`, or `none`. |

### Reading order

| Export | Description |
| --- | --- |
| `readingOrder(items)` | Returns a new array sorted into visual rows (items whose vertical centers are within `0.55 × min(height, rowHeight)` of the row anchor) and left to right within each row. |
| `centerY(item)` | Vertical center `y + height / 2` of an orderable item. |
| `OrderableItem` | Type accepted by `readingOrder`: `{ x: number; y: number; height: number }`. |

### Scene mode

| Export | Description |
| --- | --- |
| `SCENE_AUTO_TRIGGER_SHARE` | `0.3` — foreground frame share that switches `scene: "auto"` to scene mode. |
| `isSceneDominant(stats, pixelCount, share?)` | Returns true when the largest labeled foreground component covers at least `share` of the frame. |
| `extractScene(image, resolved)` | Runs the scene pipeline directly with resolved options; returns `{ sprites, info, overlay }` without mutating the input. |
| `floodBackground(image, tolerance, seedMask?)` | 4-connected smooth border flood; transparent pixels are always background; returns a `Uint8Array` background mask. |
| `gaussianBlur(input, width, height, sigma, radius)` | Separable Gaussian blur on a float plane with reflect-101 borders. |
| `closeEllipse7x7(input, width, height)` | 7×7 ellipse grayscale closing (black-hat support). |
| `boxBlurMask(mask, width, height, window)` | Mean of a 0/1 mask over a square window with reflect-101 borders. |
| `closeMaskSquare(mask, width, height, radius)` | Binary square closing (separable, clipped borders). |
| `fillHoles(mask, width, height)` | Fills every hole enclosed by the mask. |

### Color and rendering

| Export | Description |
| --- | --- |
| `rgbToHsv(r, g, b)` | Converts to OpenCV-scale HSV (`H 0–179`, `S 0–255`, `V 0–255`). |
| `computeHsvPlanes(image)` | Returns `{ h, s, v }` typed arrays for the whole image. |
| `colorDistance(a, b)` | Euclidean RGB distance between two colors. |
| `squaredDistanceToColor(data, offset, color)` | Squared RGB distance between a pixel and a color. |
| `renderOverlay(image, bg2, labels, drops, pocketMask)` | Builds the opaque QA overlay for the flat-sheet pipeline. |
| `renderSceneOverlay(image, backgroundMask, keepMask)` | Builds the opaque QA overlay for scene mode (background magenta, dropped backdrop amber, kept pixels untouched). |
| `buildContactSheet(sprites, options?)` | Composes `{ image }` items onto dark cells; returns an opaque `RgbaImage`. |

### PNG I/O, utilities, and constants

| Export | Description |
| --- | --- |
| `readPngFile(filePath)` / `writePngFile(filePath, image)` | PNG file helpers (parent directories are created on write). |
| `decodePng(bytes)` / `encodePng(image)` | PNG buffer helpers (8-bit RGBA). |
| `parseHexColor(value)` / `isHexColor(value)` | Hex color parsing (`#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`; alpha ignored) and validation. |
| `formatHexColor(color)` | Formats `{ r, g, b }` as lowercase `#rrggbb`. |
| `parseColorOption(value)` / `normalizeColor(value)` / `normalizeColorValue(value, name?)` | Color option parsing and validation helpers. |
| `createImage(width, height, fill?)` / `cloneImage(image)` / `assertRgbaImage(image, name?)` | RGBA image helpers. |
| `VERSION` | Library version string. |
| `TRANSPARENT_ALPHA_THRESHOLD` | `128` — pixels with alpha below this value count as transparent background. |
| `DEFAULT_CONTACT_CELL_SIZE`, `DEFAULT_CONTACT_GAP` | `200`, `8` — default contact sheet cell size and gutter in pixels. |
| `PIXEL_KEEP`, `PIXEL_BACKGROUND`, `PIXEL_GRID`, `PIXEL_DROPPED`, `PIXEL_POCKET` | Per-pixel classification constants (`0`–`4`). |

All option and result shapes are exported as TypeScript types: `RgbaImage`, `RGB`, `RGBA`, `ColorValue`, `GroupMode`, `SceneMode`, `ExtractMode`, `ExtractOptions`, `ResolvedExtractOptions`, `Rect`, `ExtractedSprite`, `LineBand`, `BackgroundInfo`, `DropReason`, `DroppedCounts`, `ExtractStats`, `ExtractInfo`, `ExtractResult`, `BackgroundDetection`, `DetectBackgroundOptions`, `LineDetection`, `DetectLinesOptions`, `ComponentStat`, `ComponentLabeling`, `LabelComponentsOptions`, `Hsv`, `HsvPlanes`, `RawComponent`, `FilterOptions`, `FilterResult`, `PocketOptions`, `PocketResult`, `GroupComponent`, `GroupOptions`, `ComponentGroup`, `OrderableItem`, `ContactSheetOptions`, and more.

## Development

```bash
npm install        # install dependencies
npm run typecheck  # tsc --noEmit (strict)
npm test           # vitest run
npm run build      # tsup -> dist/ (ESM, CJS, .d.ts, CLI binary)
npm run dev        # tsup --watch
```

GitHub Actions CI runs `typecheck`, `test`, `build`, and a CLI smoke check on **Node 18, 20, and 22** across **Ubuntu, Windows, and macOS**.

Tests use synthetic PNG fixtures generated in code (decorated asset sheets and a gradient full scene) — there are no binary fixtures or network calls.

See [CHANGELOG.md](CHANGELOG.md) for release notes.

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening an issue or pull request, follow the [Code of Conduct](CODE_OF_CONDUCT.md), and report security issues privately as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE) © PIXLORA

Built for the indie gamedev community by PIXLORA (https://pixlora.io.vn)
