#!/usr/bin/env node
import { Command, CommanderError } from 'commander';
import { existsSync, mkdirSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import type { Dirent } from 'node:fs';
import path from 'node:path';
import {
  DEFAULT_CONTACT_CELL_SIZE,
  DEFAULT_CONTACT_GAP,
  DEFAULT_EXTRACT_OPTIONS,
  GROUP_MODES,
  buildContactSheet,
  extractSprites,
  formatHexColor,
  parseHexColor,
  readPngFile,
  writePngFile,
} from './index';
import type {
  BackgroundInfo,
  ExtractMode,
  ExtractOptions,
  ExtractStats,
  GroupMode,
  ResolvedExtractOptions,
  SceneMode,
} from './types';
import { VERSION } from './version';

export interface CliIO {
  writeStdout?: (chunk: string) => void;
  writeStderr?: (chunk: string) => void;
  cwd?: string;
}

export interface ManifestBackground {
  inner: string;
  outer: string;
  explicit: boolean;
}

export type ManifestSettings = Omit<ResolvedExtractOptions, 'background'> & {
  background: string | null;
};

export interface ManifestSprite {
  name: string;
  file: string;
  x: number;
  y: number;
  width: number;
  height: number;
  paddedWidth: number;
  paddedHeight: number;
  area: number;
  parts: number;
}

export interface ExtractManifest {
  generator: { name: 'sprite-lift'; version: string };
  source: { file: string; width: number; height: number };
  background: ManifestBackground;
  /** Pipeline that produced the manifest: "sheet" or "scene". */
  mode: ExtractMode;
  settings: ManifestSettings;
  stats: ExtractStats;
  count: number;
  sprites: ManifestSprite[];
}

export interface ExtractOutputSummary {
  input: string;
  outputDir: string;
  manifest: string | null;
  overlay: string | null;
  contactSheet: string | null;
  width: number;
  height: number;
  background: ManifestBackground;
  mode: ExtractMode;
  count: number;
  stats: ExtractStats;
  sprites: ManifestSprite[];
}

export interface ExtractSummary {
  ok: true;
  command: 'extract';
  outputs: ExtractOutputSummary[];
}

export type CliSummary = ExtractSummary;

interface CommandOptions {
  output?: string;
  prefix: string;
  background?: string;
  innerTolerance: string;
  outerTolerance: string;
  minBackgroundArea: string;
  lineLength: string;
  lineBandFraction: string;
  minArea: string;
  group: string;
  groupGap: string;
  satelliteRatio: string;
  satelliteBboxGap: string;
  satellitePixelDistance: string;
  pocketTolerance: string;
  pocketAverageTolerance: string;
  pocketMinArea: string;
  pocketMinSide: string;
  pocketMinFill: string;
  pocketMaxAspect: string;
  padding: string;
  lines: boolean;
  text: boolean;
  pockets: boolean;
  scene?: boolean;
  overlay: boolean;
  contactSheet: boolean;
  contactColumns?: string;
  contactCellSize: string;
  contactGap: string;
  manifest: boolean;
  json: boolean;
}

interface RunContext {
  cwd: string;
  log: (message: string) => void;
}

const PREFIX_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function normalizeKey(filePath: string): string {
  const resolved = path.resolve(filePath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function displayPath(target: string, cwd: string): string {
  const relative = path.relative(cwd, target);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    return relative || '.';
  }
  return relative;
}

function isFile(filePath: string): boolean {
  try {
    return statSync(filePath).isFile();
  } catch {
    return false;
  }
}

function isDirectory(filePath: string): boolean {
  try {
    return statSync(filePath).isDirectory();
  } catch {
    return false;
  }
}

function writeTextFile(filePath: string, content: string): void {
  mkdirSync(path.dirname(path.resolve(filePath)), { recursive: true });
  writeFileSync(filePath, content, 'utf8');
}

function comparePaths(first: string, second: string): number {
  return first.localeCompare(second, 'en', { numeric: true, sensitivity: 'base' });
}

// ---------------------------------------------------------------------------
// Input resolution (files, directories, and portable glob expansion)
// ---------------------------------------------------------------------------

function hasGlobMagic(value: string): boolean {
  return value.includes('*') || value.includes('?');
}

function globToRegExp(glob: string): RegExp {
  let pattern = '^';
  for (let i = 0; i < glob.length; i += 1) {
    const char = glob[i] ?? '';
    if (char === '*') {
      if (glob[i + 1] === '*') {
        i += 1;
        if (glob[i + 1] === '/') {
          i += 1;
          pattern += '(?:.*/)?';
        } else {
          pattern += '.*';
        }
      } else {
        pattern += '[^/]*';
      }
    } else if (char === '?') {
      pattern += '[^/]';
    } else {
      pattern += char.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }
  }
  pattern += '$';
  return new RegExp(pattern, process.platform === 'win32' ? 'i' : '');
}

function expandGlob(rawPattern: string, cwd: string): string[] {
  const normalized = rawPattern.replace(/\\/g, '/');
  const segments = normalized.split('/');
  const firstMagic = segments.findIndex((segment) => hasGlobMagic(segment));
  if (firstMagic === -1) return [];

  const prefixSegments = segments.slice(0, firstMagic);
  const globPattern = segments.slice(firstMagic).join('/');
  let root: string;
  if (prefixSegments.length === 0) {
    root = cwd;
  } else {
    const prefix = prefixSegments.join('/');
    const adjusted = /^[A-Za-z]:$/.test(prefix) ? `${prefix}/` : prefix;
    root = path.resolve(cwd, adjusted);
  }
  if (!isDirectory(root)) return [];

  const matcher = globToRegExp(globPattern);
  const maxDepth = globPattern.includes('**')
    ? Number.POSITIVE_INFINITY
    : globPattern.split('/').length;
  const matches: string[] = [];

  const walk = (dir: string, relativePrefix: string, depth: number): void => {
    let entries: Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const entryName = String(entry.name);
      const relative = relativePrefix ? `${relativePrefix}/${entryName}` : entryName;
      const fullPath = path.join(dir, entryName);
      if (entry.isDirectory()) {
        if (depth + 1 < maxDepth) walk(fullPath, relative, depth + 1);
      } else if (entry.isFile()) {
        if (matcher.test(relative)) matches.push(fullPath);
      }
    }
  };

  walk(root, '', 0);
  matches.sort(comparePaths);
  return matches;
}

function resolveInputs(patterns: string[], cwd: string): string[] {
  const resolved: string[] = [];
  const seen = new Set<string>();

  const add = (absolutePath: string): void => {
    const key = normalizeKey(absolutePath);
    if (seen.has(key)) return;
    seen.add(key);
    resolved.push(absolutePath);
  };

  for (const raw of patterns) {
    if (!raw || raw.trim().length === 0) {
      throw new Error('Input path must not be empty.');
    }
    const direct = path.resolve(cwd, raw);
    if (existsSync(direct)) {
      if (isDirectory(direct)) {
        const files = readdirSync(direct, { withFileTypes: true })
          .filter((entry) => entry.isFile() && /\.png$/i.test(String(entry.name)))
          .map((entry) => String(entry.name))
          .sort(comparePaths);
        if (files.length === 0) {
          throw new Error(`No PNG files found in directory "${raw}".`);
        }
        for (const file of files) add(path.join(direct, file));
      } else if (isFile(direct)) {
        if (!/\.png$/i.test(direct)) {
          throw new Error(`Unsupported input "${raw}": sprite-lift accepts PNG files only.`);
        }
        add(direct);
      } else {
        throw new Error(`Input "${raw}" is neither a file nor a directory.`);
      }
      continue;
    }

    if (hasGlobMagic(raw)) {
      const pngFiles = expandGlob(raw, cwd).filter((file) => /\.png$/i.test(file));
      if (pngFiles.length === 0) {
        throw new Error(`No PNG files matched pattern "${raw}".`);
      }
      for (const file of pngFiles) add(file);
      continue;
    }

    throw new Error(`Input file or directory not found: "${raw}".`);
  }

  return resolved;
}

// ---------------------------------------------------------------------------
// Option parsing and validation
// ---------------------------------------------------------------------------

function rangeDescription(min: number, max: number): string {
  return max === Number.MAX_SAFE_INTEGER ? `>= ${min}` : `between ${min} and ${max}`;
}

function parseIntegerOption(
  raw: string,
  flag: string,
  min: number,
  max = Number.MAX_SAFE_INTEGER,
): number {
  const trimmed = raw.trim();
  const value = /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(
      `Invalid ${flag} "${raw}": expected an integer ${rangeDescription(min, max)}.`,
    );
  }
  return value;
}

function parseNumberOption(
  raw: string,
  flag: string,
  min: number,
  max = Number.POSITIVE_INFINITY,
): number {
  const trimmed = raw.trim();
  const validSyntax = /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed);
  const value = validSyntax ? Number(trimmed) : Number.NaN;
  if (!Number.isFinite(value) || value < min || value > max) {
    const range = Number.isFinite(max) ? `between ${min} and ${max}` : `>= ${min}`;
    throw new Error(`Invalid ${flag} "${raw}": expected a number ${range}.`);
  }
  return value;
}

function parseGroupOption(raw: string): GroupMode {
  const value = raw.trim().toLowerCase();
  if (!(GROUP_MODES as readonly string[]).includes(value)) {
    throw new Error(
      `Invalid --group "${raw}": expected one of ${GROUP_MODES.join(', ')}.`,
    );
  }
  return value as GroupMode;
}

function parseBackgroundOption(raw: string): string {
  try {
    return formatHexColor(parseHexColor(raw));
  } catch {
    throw new Error(
      `Invalid --background "${raw}": expected a hex color such as "#a9bac2".`,
    );
  }
}

function parsePrefixOption(raw: string): string {
  const trimmed = raw.trim();
  if (!PREFIX_PATTERN.test(trimmed)) {
    throw new Error(
      `Invalid --prefix "${raw}": expected letters, digits, "_" or "-", starting with a letter or digit.`,
    );
  }
  return trimmed;
}

function manifestBackground(background: BackgroundInfo): ManifestBackground {
  return {
    inner: formatHexColor(background.inner),
    outer: formatHexColor(background.outer),
    explicit: background.explicit,
  };
}

function manifestSettings(options: ResolvedExtractOptions): ManifestSettings {
  return {
    ...options,
    background: options.background === null ? null : formatHexColor(options.background),
  };
}

function resolveOutputDirectory(rawOutput: string, cwd: string): string {
  const absolute = path.resolve(cwd, rawOutput);
  if (existsSync(absolute) ? !isDirectory(absolute) : /\.png$/i.test(rawOutput.trim())) {
    throw new Error(`Output must be a directory (received "${rawOutput}").`);
  }
  return absolute;
}

function assertDirectoryTarget(directory: string, cwd: string): void {
  if (existsSync(directory) && !isDirectory(directory)) {
    throw new Error(
      `Output path "${displayPath(directory, cwd)}" exists and is not a directory.`,
    );
  }
}

// ---------------------------------------------------------------------------
// Extraction command
// ---------------------------------------------------------------------------

function runExtract(inputs: string[], opts: CommandOptions, ctx: RunContext): ExtractSummary {
  const prefix = parsePrefixOption(opts.prefix);
  const background =
    opts.background !== undefined ? parseBackgroundOption(opts.background) : undefined;
  const innerTolerance = parseNumberOption(opts.innerTolerance, '--inner-tolerance', 0);
  const outerTolerance = parseNumberOption(opts.outerTolerance, '--outer-tolerance', 0);
  const minBackgroundArea = parseIntegerOption(
    opts.minBackgroundArea,
    '--min-background-area',
    0,
  );
  const lineLength = parseIntegerOption(opts.lineLength, '--line-length', 1);
  const lineBandFraction = parseNumberOption(
    opts.lineBandFraction,
    '--line-band-fraction',
    0,
    1,
  );
  const minArea = parseIntegerOption(opts.minArea, '--min-area', 0);
  const group = parseGroupOption(opts.group);
  const groupGap = parseIntegerOption(opts.groupGap, '--group-gap', 0);
  const satelliteRatio = parseNumberOption(opts.satelliteRatio, '--satellite-ratio', 0, 1);
  const satelliteBboxGap = parseIntegerOption(
    opts.satelliteBboxGap,
    '--satellite-bbox-gap',
    0,
  );
  const satellitePixelDistance = parseNumberOption(
    opts.satellitePixelDistance,
    '--satellite-pixel-distance',
    0,
  );
  const pocketTolerance = parseNumberOption(opts.pocketTolerance, '--pocket-tolerance', 0);
  const pocketAverageTolerance = parseNumberOption(
    opts.pocketAverageTolerance,
    '--pocket-average-tolerance',
    0,
  );
  const pocketMinArea = parseIntegerOption(opts.pocketMinArea, '--pocket-min-area', 0);
  const pocketMinSide = parseIntegerOption(opts.pocketMinSide, '--pocket-min-side', 1);
  const pocketMinFill = parseNumberOption(opts.pocketMinFill, '--pocket-min-fill', 0, 1);
  const pocketMaxAspect = parseNumberOption(opts.pocketMaxAspect, '--pocket-max-aspect', 0);
  const padding = parseIntegerOption(opts.padding, '--padding', 0);
  const contactColumns =
    opts.contactColumns !== undefined
      ? parseIntegerOption(opts.contactColumns, '--contact-columns', 1)
      : undefined;
  const contactCellSize = parseIntegerOption(opts.contactCellSize, '--contact-cell-size', 3);
  const contactGap = parseIntegerOption(opts.contactGap, '--contact-gap', 0);
  const scene: SceneMode =
    opts.scene === true ? 'force' : opts.scene === false ? 'off' : 'auto';

  const extractOptions: ExtractOptions = {
    innerTolerance,
    outerTolerance,
    minBackgroundArea,
    lineLength,
    lineBandFraction,
    minArea,
    group,
    groupGap,
    satelliteRatio,
    satelliteBboxGap,
    satellitePixelDistance,
    pocketTolerance,
    pocketAverageTolerance,
    pocketMinArea,
    pocketMinSide,
    pocketMinFill,
    pocketMaxAspect,
    padding,
    removeLines: opts.lines,
    removeText: opts.text,
    removePockets: opts.pockets,
    namePrefix: prefix,
    scene,
  };
  if (background !== undefined) extractOptions.background = background;

  const inputFiles = resolveInputs(inputs, ctx.cwd);
  const batch = inputFiles.length > 1;
  const jobs: Array<{ input: string; outputDir: string }> = [];

  if (!batch) {
    const inputPath = inputFiles[0] as string;
    const base = path.basename(inputPath, path.extname(inputPath));
    let outputDir: string;
    if (opts.output === undefined) {
      outputDir = path.join(path.dirname(inputPath), `${base}-sprites`);
    } else {
      outputDir = resolveOutputDirectory(opts.output, ctx.cwd);
    }
    assertDirectoryTarget(outputDir, ctx.cwd);
    jobs.push({ input: inputPath, outputDir });
  } else {
    if (opts.output === undefined) {
      throw new Error('An output directory is required for multiple inputs (use -o <dir>).');
    }
    const outputRoot = resolveOutputDirectory(opts.output, ctx.cwd);
    assertDirectoryTarget(outputRoot, ctx.cwd);
    const seenOutputs = new Set<string>();
    for (const inputPath of inputFiles) {
      const base = path.basename(inputPath, path.extname(inputPath));
      const outputDir = path.join(outputRoot, `${base}-sprites`);
      const key = normalizeKey(outputDir);
      if (seenOutputs.has(key)) {
        throw new Error(
          `Multiple inputs map to the same output directory "${base}-sprites". Rename the inputs or extract them separately.`,
        );
      }
      seenOutputs.add(key);
      assertDirectoryTarget(outputDir, ctx.cwd);
      jobs.push({ input: inputPath, outputDir });
    }
  }

  const outputs: ExtractOutputSummary[] = [];
  for (const job of jobs) {
    const image = readPngFile(job.input);
    const result = extractSprites(image, extractOptions);
    const backgroundOut = manifestBackground(result.info.background);
    const settingsOut = manifestSettings(result.info.options);

    const manifestSprites: ManifestSprite[] = [];
    const summarySprites: ManifestSprite[] = [];
    for (const sprite of result.sprites) {
      const fileName = `${sprite.name}.png`;
      const filePath = path.join(job.outputDir, fileName);
      writePngFile(filePath, sprite.image);
      const entry: ManifestSprite = {
        name: sprite.name,
        file: fileName,
        x: sprite.x,
        y: sprite.y,
        width: sprite.width,
        height: sprite.height,
        paddedWidth: sprite.image.width,
        paddedHeight: sprite.image.height,
        area: sprite.area,
        parts: sprite.parts,
      };
      manifestSprites.push(entry);
      summarySprites.push({ ...entry, file: filePath });
    }

    let manifestPath: string | null = null;
    if (opts.manifest) {
      manifestPath = path.join(job.outputDir, 'manifest.json');
      const manifest: ExtractManifest = {
        generator: { name: 'sprite-lift', version: VERSION },
        source: {
          file: path.basename(job.input),
          width: result.info.width,
          height: result.info.height,
        },
        background: backgroundOut,
        mode: result.info.mode,
        settings: settingsOut,
        stats: result.info.stats,
        count: result.sprites.length,
        sprites: manifestSprites,
      };
      writeTextFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    }

    let overlayPath: string | null = null;
    if (opts.overlay) {
      overlayPath = path.join(job.outputDir, 'overlay.png');
      writePngFile(overlayPath, result.overlay);
    }

    let contactSheetPath: string | null = null;
    if (opts.contactSheet) {
      contactSheetPath = path.join(job.outputDir, 'contact-sheet.png');
      writePngFile(
        contactSheetPath,
        buildContactSheet(result.sprites, {
          columns: contactColumns,
          cellSize: contactCellSize,
          gap: contactGap,
        }),
      );
    }

    const { stats } = result.info;
    if (result.info.mode === 'scene') {
      ctx.log(
        `${displayPath(job.input, ctx.cwd)} -> ${displayPath(job.outputDir, ctx.cwd)}: ` +
          `${result.sprites.length} sprite${result.sprites.length === 1 ? '' : 's'} ` +
          `(${result.info.width}x${result.info.height}, background ${backgroundOut.inner}` +
          `${backgroundOut.explicit ? ' explicit' : ''}, scene mode, ${stats.rawComponents} raw components, ` +
          `${stats.backdropPixels} backdrop pixels)`,
      );
    } else {
      ctx.log(
        `${displayPath(job.input, ctx.cwd)} -> ${displayPath(job.outputDir, ctx.cwd)}: ` +
          `${result.sprites.length} sprite${result.sprites.length === 1 ? '' : 's'} ` +
          `(${result.info.width}x${result.info.height}, background ${backgroundOut.inner}` +
          `${backgroundOut.explicit ? ' explicit' : ''}, ${stats.rawComponents} raw / ` +
          `${stats.keptComponents} kept components, ${stats.pocketCount} pocket` +
          `${stats.pocketCount === 1 ? '' : 's'} removed)`,
      );
    }
    if (manifestPath !== null) {
      ctx.log(`Wrote ${displayPath(manifestPath, ctx.cwd)}`);
    }
    if (overlayPath !== null) {
      ctx.log(`Wrote ${displayPath(overlayPath, ctx.cwd)} (QA overlay)`);
    }
    if (contactSheetPath !== null) {
      ctx.log(`Wrote ${displayPath(contactSheetPath, ctx.cwd)} (contact sheet)`);
    }

    outputs.push({
      input: job.input,
      outputDir: job.outputDir,
      manifest: manifestPath,
      overlay: overlayPath,
      contactSheet: contactSheetPath,
      width: result.info.width,
      height: result.info.height,
      background: backgroundOut,
      mode: result.info.mode,
      count: result.sprites.length,
      stats,
      sprites: summarySprites,
    });
  }

  return { ok: true, command: 'extract', outputs };
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

/**
 * Runs the CLI programmatically. Returns the process exit code (0 success,
 * 1 failure) and writes all output through the provided streams.
 */
export async function runCli(argv: string[], io: CliIO = {}): Promise<number> {
  const writeOut = io.writeStdout ?? ((chunk: string) => { process.stdout.write(chunk); });
  const writeErr = io.writeStderr ?? ((chunk: string) => { process.stderr.write(chunk); });
  const cwd = io.cwd ?? process.cwd();
  let jsonRequested = argv.includes('--json');

  const defaults = DEFAULT_EXTRACT_OPTIONS;
  const program = new Command();
  program
    .name('sprite-lift')
    .description(
      'Lift every sprite off an illustrated asset sheet and segment full game scenes into object cutouts. Automatic background, grid, frame, label, and pocket removal with transparent PNG cutouts, a JSON manifest, and a QA overlay. 100% offline, zero native dependencies.',
    )
    .version(VERSION, '-V, --version', 'output the version number')
    .argument('<inputs...>', 'PNG file(s), directories, or glob patterns')
    .option('-o, --output <dir>', 'output directory (required for multiple inputs)')
    .option('--prefix <name>', 'filename prefix for extracted sprites', defaults.namePrefix)
    .option(
      '--background <hex>',
      'explicit sheet background color, skipping auto-detection (quote it, e.g. "#a9bac2")',
    )
    .option('--scene', 'force scene mode: segment a full game scene into object cutouts')
    .option('--no-scene', 'disable automatic scene mode and always use the sheet pipeline')
    .option(
      '--inner-tolerance <n>',
      'max RGB distance from the inner background center',
      String(defaults.innerTolerance),
    )
    .option(
      '--outer-tolerance <n>',
      'max RGB distance from the outer margin center',
      String(defaults.outerTolerance),
    )
    .option(
      '--min-background-area <n>',
      'keep the largest background candidate even below N pixels',
      String(defaults.minBackgroundArea),
    )
    .option(
      '--line-length <n>',
      'minimum run length in pixels for grid line detection',
      String(defaults.lineLength),
    )
    .option(
      '--line-band-fraction <n>',
      'share of rows/columns a line band must cover (0..1)',
      String(defaults.lineBandFraction),
    )
    .option(
      '--pocket-tolerance <n>',
      'max RGB distance from the background for pocket pixels',
      String(defaults.pocketTolerance),
    )
    .option(
      '--pocket-average-tolerance <n>',
      'max mean RGB distance from the background for a pocket',
      String(defaults.pocketAverageTolerance),
    )
    .option(
      '--pocket-min-area <n>',
      'minimum area in pixels of an enclosed pocket to remove',
      String(defaults.pocketMinArea),
    )
    .option(
      '--pocket-min-side <n>',
      'minimum width and height in pixels of a pocket to remove',
      String(defaults.pocketMinSide),
    )
    .option(
      '--pocket-min-fill <n>',
      'minimum fill ratio of a pocket bounding box (0..1)',
      String(defaults.pocketMinFill),
    )
    .option(
      '--pocket-max-aspect <n>',
      'maximum width/height aspect ratio of a pocket',
      String(defaults.pocketMaxAspect),
    )
    .option(
      '--min-area <n>',
      'drop foreground components smaller than N pixels',
      String(defaults.minArea),
    )
    .option(
      '--group <mode>',
      'grouping mode: satellite, bbox, gap, or none',
      defaults.group,
    )
    .option(
      '--group-gap <n>',
      'max bounding-box gap for --group gap',
      String(defaults.groupGap),
    )
    .option(
      '--satellite-ratio <n>',
      'max satellite width/height ratio relative to its parent (0..1)',
      String(defaults.satelliteRatio),
    )
    .option(
      '--satellite-bbox-gap <n>',
      'max bounding-box gap in pixels between a satellite and its parent',
      String(defaults.satelliteBboxGap),
    )
    .option(
      '--satellite-pixel-distance <n>',
      'max nearest-pixel distance between a satellite and its parent',
      String(defaults.satellitePixelDistance),
    )
    .option(
      '--padding <n>',
      'transparent padding around each cutout in pixels',
      String(defaults.padding),
    )
    .option('--no-lines', 'keep grid lines, separators, and the decorative frame')
    .option('--no-text', 'keep title banners, label pills, text, and thin rules')
    .option('--no-pockets', 'keep enclosed background-colored pockets')
    .option('--overlay', 'write overlay.png (QA mask of every removed pixel)', false)
    .option(
      '--contact-sheet',
      'write contact-sheet.png with all cutouts on dark cells',
      false,
    )
    .option('--contact-columns <n>', 'number of columns in the contact sheet')
    .option(
      '--contact-cell-size <n>',
      'square cell size of the contact sheet in pixels',
      String(DEFAULT_CONTACT_CELL_SIZE),
    )
    .option(
      '--contact-gap <n>',
      'gutter between contact sheet cells in pixels',
      String(DEFAULT_CONTACT_GAP),
    )
    .option('--no-manifest', 'skip writing manifest.json')
    .option('--json', 'print a machine-readable JSON summary to stdout', false)
    .configureOutput({ writeOut, writeErr })
    .addHelpText(
      'after',
      `
Examples:
  # Extract every sprite into ./sprites with a QA overlay and contact sheet
  $ sprite-lift sheet.png -o ./sprites --overlay --contact-sheet

  # Explicit background color, keep tiny props, custom filename prefix
  $ sprite-lift sheet.png -o ./sprites --background "#a9bac2" --min-area 40 --prefix hero

  # Batch extract (globs are expanded internally on every OS)
  $ sprite-lift "./sheets/*.png" -o ./out --json

  # Segment a full game scene into object cutouts (auto-detected by default)
  $ sprite-lift scene.png -o ./scene-objects --overlay --contact-sheet

Grouping modes:
  satellite (default)  attach small nearby fragments to the neighbouring sprite
  bbox                 merge components whose bounding boxes overlap
  gap                  merge components separated by at most --group-gap pixels
  none                 keep every component as its own sprite

Scene mode:
  Turns on automatically when one foreground component covers a large share of
  the frame. The background is grown from the frame border through smooth
  colors, detached islands (HUD, clouds) are kept whole, and dense detail regions
  inside the main scene component become object cutouts. Use --scene to force
  it and --no-scene to disable it. In scene overlay.png, amber marks the
  unclaimed backdrop.

Without -o, a single input writes next to the sheet in <name>-sprites/.`,
    )
    .exitOverride()
    .action((inputs: string[], opts: CommandOptions) => {
      jsonRequested = Boolean(opts.json);
      const log = (message: string): void => {
        if (!opts.json) writeOut(`${message}\n`);
      };
      const summary = runExtract(inputs, opts, { cwd, log });
      if (opts.json) {
        writeOut(`${JSON.stringify(summary, null, 2)}\n`);
      }
    });

  try {
    await program.parseAsync(argv, { from: 'user' });
  } catch (error) {
    if (error instanceof CommanderError) {
      if (error.exitCode === 0) return 0;
      // Commander already printed the diagnostic through writeErr.
      return error.exitCode || 1;
    }
    const message = errorMessage(error);
    if (jsonRequested) {
      writeOut(`${JSON.stringify({ ok: false, error: message }, null, 2)}\n`);
    } else {
      writeErr(`sprite-lift: error: ${message}\n`);
    }
    return 1;
  }

  return 0;
}

function isDirectRun(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  let resolved = entry;
  try {
    resolved = realpathSync(entry);
  } catch {
    // Keep the original path when it cannot be resolved.
  }
  const entryName = path.basename(resolved).toLowerCase();
  // Matches `node dist/cli.js`, `npx sprite-lift`, and npm bin symlinks (which
  // resolve to cli.js on POSIX and remain named sprite-lift when copied).
  return /^(?:cli\.(?:js|cjs|mjs|ts)|sprite-lift(?:\.(?:js|cjs|mjs))?)$/.test(entryName);
}

if (isDirectRun()) {
  runCli(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error: unknown) => {
      process.stderr.write(`sprite-lift: fatal: ${errorMessage(error)}\n`);
      process.exitCode = 1;
    });
}
