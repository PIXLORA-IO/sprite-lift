# Contributing to sprite-lift

Thanks for your interest in improving **sprite-lift**! Bug reports, documentation fixes, new heuristic ideas, and focused pull requests are all welcome.

## Development setup

**Requirements:** Node.js 18 or newer and npm.

```bash
git clone <your-fork-url>
cd sprite-lift
npm install
npm run typecheck
npm test
npm run build
```

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Strict TypeScript check (`tsc --noEmit`). |
| `npm test` | Run the Vitest suite once. |
| `npm run test:watch` | Run tests in watch mode. |
| `npm run build` | Build ESM, CJS, `.d.ts`, and the CLI bundle with tsup. |
| `npm run dev` | Rebuild in watch mode. |

## Project layout

```text
src/
├── index.ts              Public library API
├── cli.ts                CLI entry point (built to dist/cli.js)
├── types.ts              Shared options, stats, and result types
├── version.ts            Library version string (keep in sync with package.json)
├── core/
│   ├── background.ts     Inner background and outer margin detection
│   ├── color.ts          RGB/HSV conversion, HSV planes, color distance
│   ├── components.ts     Connected-component labeling and 3x3 dilation
│   ├── extract.ts        Full extraction pipeline and cutout assembly
│   ├── filter.ts         Text bands, rules, tiny fragments, frame ornaments, edges
│   ├── group.ts          Satellite, bbox, gap, and none grouping
│   ├── lines.ts          Grid, separator, and frame line detection
│   ├── options.ts        Option defaults, validation, and normalization
│   ├── order.ts          Reading-order row clustering and sorting
│   ├── pockets.ts        Enclosed background pocket detection
│   ├── render.ts         QA overlay and contact-sheet rendering
│   ├── scene.ts          Scene mode: background flood, saliency, scene extraction
│   └── utils.ts          Shared validation and color helpers
└── io/png.ts             PNG reading and writing via pngjs
test/                     Vitest suites with synthetic PNG fixtures
assets/                   README logo and demo images
```

## Coding guidelines

- **Strict TypeScript.** Avoid `any`; prefer explicit types and existing type guards.
- **Minimal dependencies.** Runtime dependencies are intentionally limited to `pngjs` and `commander`. Open an issue before proposing a new dependency.
- **Pure JavaScript only.** PNG processing must stay portable across Windows, macOS, and Linux without native modules or `node-gyp`.
- **Deterministic, offline core.** Functions in `src/core/` and `src/io/` must not make network calls, use AI services, read environment-specific state, or mutate their inputs.
- **No I/O in the core.** Core functions operate on in-memory values; logging, file discovery, and console output belong in `src/cli.ts`.
- **Keep heuristics explicit.** Tuning thresholds live in `src/core/options.ts` (or the relevant stage) with clear defaults and comments, and are exposed through `ExtractOptions` where useful.
- **Keep interfaces consistent.** When adding or changing options, update `src/types.ts`, the pipeline implementation, the CLI, tests, and `README.md` together.
- **Match the existing style.** Keep code and comments concise and focused on intent.

## Tests

- Tests use **Vitest** and generate synthetic PNG fixtures in code.
- Do not add binary fixtures, network access, or tests that depend on wall-clock timing. The demo images in `assets/` are for documentation only.
- Cover normal behavior, edge cases, and invalid input. Most validation errors are `RangeError` or `TypeError`.
- Pipeline and CLI tests assert exact statistics, rectangles, and pixel values; update those expectations deliberately when changing a heuristic and explain the change in the pull request.
- Run `npm test` and `npm run typecheck` before opening a pull request.

## Submitting changes

1. Fork the repository and create a topic branch from `main` (for example `feat/custom-line-window` or `fix/pocket-highlight-guard`).
2. Keep each pull request focused on one change.
3. Add tests for new behavior and update documentation for CLI/API changes.
4. Make sure `npm run typecheck`, `npm test`, and `npm run build` all pass.
5. Describe **what** changed and **why** in the pull request, and link any related issue. For heuristic changes, include before/after numbers from `assets/demo-sheet.png` or a minimal reproduction sheet.

By contributing, you agree that your contributions are licensed under the project's [MIT License](LICENSE).

## Releasing (maintainers)

1. Update the version in `package.json`, `package-lock.json`, `src/version.ts`, and `CHANGELOG.md` (they must stay in sync).
2. Run `npm run typecheck`, `npm test`, and `npm run build`.
3. Smoke-test the bundled CLI: `node dist/cli.js --version` and a sample extraction.
4. Commit the release, then tag it and push the tag: `git tag vX.Y.Z && git push origin main --tags`.
5. Pushing the tag triggers `.github/workflows/publish.yml`, which verifies that the tag matches `package.json` and publishes via npm OIDC Trusted Publishing (`id-token: write`); if the repository secret `NPM_TOKEN` is configured, the workflow uses that token instead. `prepublishOnly` re-runs typecheck, tests, and build.
6. For a manual publish from a logged-in checkout, run `npm publish` (`prepublishOnly` re-runs typecheck, tests, and build).
