import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { runCli } from '../src/cli';
import type { ExtractManifest, ExtractSummary, ManifestSprite } from '../src/cli';
import { VERSION, readPngFile, writePngFile } from '../src/index';
import {
  BG,
  BLUE,
  EXPECTED_SHEET_STATS,
  INK,
  ORANGE,
  PURPLE,
  ensureDir,
  getPixel,
  makeAssetSheet,
  makeScene,
  makeTempDir,
  removeTempDir,
} from './helpers';

const CLEAR = [0, 0, 0, 0];
const MAGENTA = [255, 0, 255, 255];
const AMBER = [255, 220, 0, 255];
const CYAN = [0, 200, 255, 255];
const GUTTER = [18, 22, 29, 255];
const CELL = [28, 34, 44, 255];

const EXPECTED_SETTINGS = {
  background: null,
  innerTolerance: 26,
  outerTolerance: 28,
  minBackgroundArea: 300,
  lineLength: 41,
  lineBandFraction: 0.2,
  removeLines: true,
  removeText: true,
  removePockets: true,
  pocketTolerance: 22,
  pocketAverageTolerance: 14.5,
  pocketMinArea: 24,
  pocketMinSide: 5,
  pocketMinFill: 0.4,
  pocketMaxAspect: 4,
  minArea: 80,
  group: 'satellite',
  groupGap: 0,
  satelliteRatio: 0.25,
  satelliteBboxGap: 2,
  satellitePixelDistance: 5,
  padding: 2,
  namePrefix: 'sprite',
  scene: 'auto',
} as const;

const EXPECTED_SPRITES: ManifestSprite[] = [
  {
    name: 'sprite-001',
    file: 'sprite-001.png',
    x: 40,
    y: 58,
    width: 40,
    height: 32,
    paddedWidth: 44,
    paddedHeight: 36,
    area: 1280,
    parts: 1,
  },
  {
    name: 'sprite-002',
    file: 'sprite-002.png',
    x: 170,
    y: 56,
    width: 48,
    height: 36,
    paddedWidth: 52,
    paddedHeight: 40,
    area: 1728,
    parts: 1,
  },
  {
    name: 'sprite-003',
    file: 'sprite-003.png',
    x: 52,
    y: 104,
    width: 22,
    height: 22,
    paddedWidth: 26,
    paddedHeight: 26,
    area: 288,
    parts: 1,
  },
  {
    name: 'sprite-004',
    file: 'sprite-004.png',
    x: 168,
    y: 108,
    width: 52,
    height: 40,
    paddedWidth: 56,
    paddedHeight: 44,
    area: 1700,
    parts: 2,
  },
];

interface CliResult {
  code: number;
  stdout: string;
  stderr: string;
}

async function run(args: string[], cwd: string): Promise<CliResult> {
  let stdout = '';
  let stderr = '';
  const code = await runCli(args, {
    cwd,
    writeStdout: (chunk) => {
      stdout += chunk;
    },
    writeStderr: (chunk) => {
      stderr += chunk;
    },
  });
  return { code, stdout, stderr };
}

function writeSheet(directory: string, name = 'sheet.png'): string {
  const filePath = path.join(directory, name);
  writePngFile(filePath, makeAssetSheet());
  return filePath;
}

function readManifest(outputDir: string): ExtractManifest {
  return JSON.parse(readFileSync(path.join(outputDir, 'manifest.json'), 'utf8')) as ExtractManifest;
}

describe('sprite-lift CLI', () => {
  let dir: string;

  beforeEach(() => {
    dir = makeTempDir('sprite-lift-cli-');
  });

  afterEach(() => {
    removeTempDir(dir);
  });

  it('prints the version and help text', async () => {
    const version = await run(['--version'], dir);
    expect(version.code).toBe(0);
    expect(version.stdout.trim()).toBe(VERSION);
    expect(version.stderr).toBe('');
    expect((await run(['-V'], dir)).stdout.trim()).toBe(VERSION);

    const help = await run(['--help'], dir);
    expect(help.code).toBe(0);
    expect(help.stderr).toBe('');
    for (const snippet of [
      'Usage: sprite-lift [options] <inputs...>',
      '-o, --output <dir>',
      '--prefix <name>',
      '--background <hex>',
      '--scene',
      '--no-scene',
      '--inner-tolerance <n>',
      '--outer-tolerance <n>',
      '--min-background-area <n>',
      '--line-length <n>',
      '--line-band-fraction <n>',
      '--pocket-tolerance <n>',
      '--pocket-average-tolerance <n>',
      '--pocket-min-area <n>',
      '--pocket-min-side <n>',
      '--pocket-min-fill <n>',
      '--pocket-max-aspect <n>',
      '--min-area <n>',
      '--group <mode>',
      '--group-gap <n>',
      '--satellite-ratio <n>',
      '--satellite-bbox-gap <n>',
      '--satellite-pixel-distance <n>',
      '--padding <n>',
      '--no-lines',
      '--no-text',
      '--no-pockets',
      '--overlay',
      '--contact-sheet',
      '--contact-columns <n>',
      '--contact-cell-size <n>',
      '--contact-gap <n>',
      '--no-manifest',
      '--json',
      'Examples:',
      'Grouping modes:',
      'satellite (default)',
      'Scene mode:',
      'Without -o, a single input writes next to the sheet in <name>-sprites/.',
    ]) {
      expect(help.stdout, snippet).toContain(snippet);
    }
  });

  it('writes <name>-sprites next to a single input with a manifest by default', async () => {
    const sheetPath = writeSheet(dir);
    const result = await run(['sheet.png'], dir);
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');

    const outputDir = path.join(dir, 'sheet-sprites');
    expect(result.stdout).toContain(
      'sheet.png -> sheet-sprites: 4 sprites (300x200, background #a9bac2, 9 raw / 5 kept components, 1 pocket removed)',
    );
    expect(result.stdout).toContain(`Wrote ${path.join('sheet-sprites', 'manifest.json')}`);

    expect(existsSync(path.join(outputDir, 'manifest.json'))).toBe(true);
    expect(existsSync(path.join(outputDir, 'overlay.png'))).toBe(false);
    expect(existsSync(path.join(outputDir, 'contact-sheet.png'))).toBe(false);

    const manifest = readManifest(outputDir);
    expect(manifest.generator).toEqual({ name: 'sprite-lift', version: VERSION });
    expect(manifest.source).toEqual({ file: 'sheet.png', width: 300, height: 200 });
    expect(manifest.background).toEqual({
      inner: '#a9bac2',
      outer: '#7c8c9c',
      explicit: false,
    });
    expect(manifest.settings).toEqual(EXPECTED_SETTINGS);
    expect(manifest.stats).toEqual(EXPECTED_SHEET_STATS);
    expect(manifest.count).toBe(4);
    expect(manifest.sprites).toEqual(EXPECTED_SPRITES);

    for (const sprite of manifest.sprites) {
      const spritePath = path.join(outputDir, sprite.file);
      expect(existsSync(spritePath), sprite.file).toBe(true);
      const image = readPngFile(spritePath);
      expect(image.width).toBe(sprite.paddedWidth);
      expect(image.height).toBe(sprite.paddedHeight);
    }

    const first = readPngFile(path.join(outputDir, 'sprite-001.png'));
    expect(getPixel(first, 0, 0)).toEqual(CLEAR);
    expect(getPixel(first, 2, 2)).toEqual(BLUE);
    const ring = readPngFile(path.join(outputDir, 'sprite-003.png'));
    expect(getPixel(ring, 12, 12)).toEqual(CLEAR);
    expect(getPixel(ring, 2, 2)).toEqual(INK);
    expect(sheetPath).toBe(path.join(dir, 'sheet.png')); // input untouched and still readable
  });

  it('writes the QA overlay and contact sheet on request', async () => {
    writeSheet(dir);
    const result = await run(
      ['sheet.png', '-o', 'out', '--overlay', '--contact-sheet'],
      dir,
    );
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain(
      'sheet.png -> out: 4 sprites (300x200, background #a9bac2, 9 raw / 5 kept components, 1 pocket removed)',
    );
    expect(result.stdout).toContain(`Wrote ${path.join('out', 'manifest.json')}`);
    expect(result.stdout).toContain(`Wrote ${path.join('out', 'overlay.png')} (QA overlay)`);
    expect(result.stdout).toContain(
      `Wrote ${path.join('out', 'contact-sheet.png')} (contact sheet)`,
    );

    const outDir = path.join(dir, 'out');
    const overlay = readPngFile(path.join(outDir, 'overlay.png'));
    expect(overlay.width).toBe(300);
    expect(overlay.height).toBe(200);
    expect(getPixel(overlay, 0, 0)).toEqual(MAGENTA);
    expect(getPixel(overlay, 100, 100)).toEqual(MAGENTA);
    expect(getPixel(overlay, 14, 8)).toEqual(MAGENTA);
    expect(getPixel(overlay, 148, 20)).toEqual(MAGENTA);
    expect(getPixel(overlay, 50, 26)).toEqual(AMBER);
    expect(getPixel(overlay, 45, 45)).toEqual(AMBER);
    expect(getPixel(overlay, 46, 162)).toEqual(AMBER);
    expect(getPixel(overlay, 65, 178)).toEqual(AMBER);
    expect(getPixel(overlay, 42, 60)).toEqual(BLUE);
    expect(getPixel(overlay, 52, 104)).toEqual(INK);
    expect(getPixel(overlay, 60, 112)).toEqual(CYAN);
    expect(getPixel(overlay, 170, 110)).toEqual(PURPLE);
    expect(getPixel(overlay, 212, 112)).toEqual(ORANGE);

    const contact = readPngFile(path.join(outDir, 'contact-sheet.png'));
    // 4 sprites -> 2x2 grid of 200 px cells with 8 px gutters.
    expect(contact.width).toBe(424);
    expect(contact.height).toBe(424);
    expect(getPixel(contact, 0, 0)).toEqual(GUTTER);
    expect(getPixel(contact, 8, 8)).toEqual(CELL);
    expect(getPixel(contact, 212, 100)).toEqual(GUTTER); // gap between the two cells
    expect(getPixel(contact, 216, 8)).toEqual(CELL);
    // sprite-001 (44x36) is centered natively in cell 0: dest = (86, 90).
    expect(getPixel(contact, 108, 108)).toEqual(BLUE);
  });

  it('prints a pure JSON summary with absolute output paths', async () => {
    writeSheet(dir);
    const result = await run(
      ['sheet.png', '-o', 'out', '--overlay', '--contact-sheet', '--json'],
      dir,
    );
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).not.toContain(' -> ');
    expect(result.stdout).not.toContain('Wrote ');

    const summary = JSON.parse(result.stdout) as ExtractSummary;
    expect(summary.ok).toBe(true);
    expect(summary.command).toBe('extract');
    expect(summary.outputs).toHaveLength(1);

    const outDir = path.join(dir, 'out');
    const entry = summary.outputs[0]!;
    expect(entry.input).toBe(path.join(dir, 'sheet.png'));
    expect(entry.outputDir).toBe(outDir);
    expect(entry.manifest).toBe(path.join(outDir, 'manifest.json'));
    expect(entry.overlay).toBe(path.join(outDir, 'overlay.png'));
    expect(entry.contactSheet).toBe(path.join(outDir, 'contact-sheet.png'));
    expect(entry.width).toBe(300);
    expect(entry.height).toBe(200);
    expect(entry.background).toEqual({
      inner: '#a9bac2',
      outer: '#7c8c9c',
      explicit: false,
    });
    expect(entry.count).toBe(4);
    expect(entry.stats).toEqual(EXPECTED_SHEET_STATS);
    expect(entry.sprites).toEqual(
      EXPECTED_SPRITES.map((sprite) => ({
        ...sprite,
        file: path.join(outDir, sprite.file),
      })),
    );
    expect(existsSync(entry.manifest!)).toBe(true);
    expect(existsSync(entry.overlay!)).toBe(true);
    expect(existsSync(entry.contactSheet!)).toBe(true);
    expect(readManifest(outDir).count).toBe(4);
  });

  it('skips the manifest with --no-manifest', async () => {
    writeSheet(dir);
    const result = await run(['sheet.png', '-o', 'out', '--no-manifest', '--json'], dir);
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    const summary = JSON.parse(result.stdout) as ExtractSummary;
    const entry = summary.outputs[0]!;
    expect(entry.manifest).toBeNull();
    expect(entry.overlay).toBeNull();
    expect(entry.contactSheet).toBeNull();
    expect(existsSync(path.join(dir, 'out', 'manifest.json'))).toBe(false);
    expect(existsSync(path.join(dir, 'out', 'sprite-001.png'))).toBe(true);
    expect(existsSync(path.join(dir, 'out', 'sprite-004.png'))).toBe(true);
  });

  it('applies prefix, grouping mode, and padding options', async () => {
    writeSheet(dir);
    const result = await run(
      ['sheet.png', '-o', 'out', '--prefix', 'hero', '--group', 'none', '--padding', '0'],
      dir,
    );
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain(
      'sheet.png -> out: 5 sprites (300x200, background #a9bac2, 9 raw / 5 kept components, 1 pocket removed)',
    );

    const outDir = path.join(dir, 'out');
    const manifest = readManifest(outDir);
    expect(manifest.settings.namePrefix).toBe('hero');
    expect(manifest.settings.group).toBe('none');
    expect(manifest.settings.padding).toBe(0);
    expect(manifest.count).toBe(5);
    expect(manifest.stats.objectCount).toBe(5);
    expect(manifest.stats.multiPartObjects).toBe(0);
    expect(manifest.stats.keptComponents).toBe(5);
    expect(manifest.stats.rawComponents).toBe(9);
    expect(manifest.stats.pocketCount).toBe(1);
    expect(manifest.sprites).toEqual([
      {
        name: 'hero-001',
        file: 'hero-001.png',
        x: 40,
        y: 58,
        width: 40,
        height: 32,
        paddedWidth: 40,
        paddedHeight: 32,
        area: 1280,
        parts: 1,
      },
      {
        name: 'hero-002',
        file: 'hero-002.png',
        x: 170,
        y: 56,
        width: 48,
        height: 36,
        paddedWidth: 48,
        paddedHeight: 36,
        area: 1728,
        parts: 1,
      },
      {
        name: 'hero-003',
        file: 'hero-003.png',
        x: 52,
        y: 104,
        width: 22,
        height: 22,
        paddedWidth: 22,
        paddedHeight: 22,
        area: 288,
        parts: 1,
      },
      {
        name: 'hero-004',
        file: 'hero-004.png',
        x: 210,
        y: 110,
        width: 10,
        height: 10,
        paddedWidth: 10,
        paddedHeight: 10,
        area: 100,
        parts: 1,
      },
      {
        name: 'hero-005',
        file: 'hero-005.png',
        x: 168,
        y: 108,
        width: 40,
        height: 40,
        paddedWidth: 40,
        paddedHeight: 40,
        area: 1600,
        parts: 1,
      },
    ]);
    expect(existsSync(path.join(outDir, 'hero-001.png'))).toBe(true);
    expect(existsSync(path.join(outDir, 'hero-005.png'))).toBe(true);
    expect(existsSync(path.join(outDir, 'sprite-001.png'))).toBe(false);
    // 22x22 cutout with padding 0 keeps the transparent pocket center.
    const ring = readPngFile(path.join(outDir, 'hero-003.png'));
    expect(ring.width).toBe(22);
    expect(ring.height).toBe(22);
    expect(getPixel(ring, 9, 9)).toEqual(CLEAR);
    expect(getPixel(ring, 0, 0)).toEqual(INK);
  });

  it('exposes background, line, pocket, and satellite tuning flags', async () => {
    writeSheet(dir);
    const result = await run(
      [
        'sheet.png',
        '-o',
        'out',
        '--pocket-min-area',
        '200',
        '--satellite-ratio',
        '0',
        '--satellite-bbox-gap',
        '4',
        '--satellite-pixel-distance',
        '2.5',
        '--min-background-area',
        '500',
        '--line-length',
        '31',
        '--line-band-fraction',
        '0.25',
        '--pocket-tolerance',
        '18',
        '--pocket-average-tolerance',
        '12',
        '--pocket-min-side',
        '6',
        '--pocket-min-fill',
        '0.5',
        '--pocket-max-aspect',
        '3',
        '--group-gap',
        '2',
        '--padding',
        '1',
      ],
      dir,
    );
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain(
      'sheet.png -> out: 5 sprites (300x200, background #a9bac2, 9 raw / 5 kept components, 0 pockets removed)',
    );

    const outDir = path.join(dir, 'out');
    const manifest = readManifest(outDir);
    expect(manifest.settings).toEqual({
      ...EXPECTED_SETTINGS,
      minBackgroundArea: 500,
      lineLength: 31,
      lineBandFraction: 0.25,
      pocketTolerance: 18,
      pocketAverageTolerance: 12,
      pocketMinArea: 200,
      pocketMinSide: 6,
      pocketMinFill: 0.5,
      pocketMaxAspect: 3,
      groupGap: 2,
      satelliteRatio: 0,
      satelliteBboxGap: 4,
      satellitePixelDistance: 2.5,
      padding: 1,
    });
    expect(manifest.stats.pocketCount).toBe(0);
    expect(manifest.stats.pocketPixels).toBe(0);
    expect(manifest.stats.objectCount).toBe(5);
    expect(manifest.count).toBe(5);
    // With a satellite ratio of 0 the orange fragment stays its own sprite,
    // and the above-threshold pocket keeps the ring solid.
    expect(manifest.sprites).toEqual([
      {
        name: 'sprite-001',
        file: 'sprite-001.png',
        x: 40,
        y: 58,
        width: 40,
        height: 32,
        paddedWidth: 42,
        paddedHeight: 34,
        area: 1280,
        parts: 1,
      },
      {
        name: 'sprite-002',
        file: 'sprite-002.png',
        x: 170,
        y: 56,
        width: 48,
        height: 36,
        paddedWidth: 50,
        paddedHeight: 38,
        area: 1728,
        parts: 1,
      },
      {
        name: 'sprite-003',
        file: 'sprite-003.png',
        x: 52,
        y: 104,
        width: 22,
        height: 22,
        paddedWidth: 24,
        paddedHeight: 24,
        area: 484,
        parts: 1,
      },
      {
        name: 'sprite-004',
        file: 'sprite-004.png',
        x: 210,
        y: 110,
        width: 10,
        height: 10,
        paddedWidth: 12,
        paddedHeight: 12,
        area: 100,
        parts: 1,
      },
      {
        name: 'sprite-005',
        file: 'sprite-005.png',
        x: 168,
        y: 108,
        width: 40,
        height: 40,
        paddedWidth: 42,
        paddedHeight: 42,
        area: 1600,
        parts: 1,
      },
    ]);
    const ring = readPngFile(path.join(outDir, 'sprite-003.png'));
    expect(getPixel(ring, 9, 9)).toEqual(BG);
  });

  it('customizes contact sheet columns, cell size, and gap', async () => {
    writeSheet(dir);
    const result = await run(
      [
        'sheet.png',
        '-o',
        'out',
        '--contact-sheet',
        '--contact-columns',
        '1',
        '--contact-cell-size',
        '64',
        '--contact-gap',
        '4',
      ],
      dir,
    );
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');

    const contact = readPngFile(path.join(dir, 'out', 'contact-sheet.png'));
    // 4 sprites in a single column: 4 + 1 * (64 + 4) wide, 4 + 4 * (64 + 4) tall.
    expect(contact.width).toBe(72);
    expect(contact.height).toBe(276);
    expect(getPixel(contact, 0, 0)).toEqual(GUTTER);
    expect(getPixel(contact, 4, 4)).toEqual(CELL);
    // sprite-001 (44x36) is centered natively in cell 0: dest = (4 + 10, 4 + 14).
    expect(getPixel(contact, 16, 20)).toEqual(BLUE);
    expect(getPixel(contact, 4, 72)).toEqual(CELL);
    expect(getPixel(contact, 10, 69)).toEqual(GUTTER);
  });

  it('accepts an explicit --background color', async () => {
    writeSheet(dir);
    const result = await run(['sheet.png', '-o', 'out', '--background', '#A9BAC2'], dir);
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain(
      'sheet.png -> out: 4 sprites (300x200, background #a9bac2 explicit, 9 raw / 5 kept components, 0 pockets removed)',
    );

    const manifest = readManifest(path.join(dir, 'out'));
    expect(manifest.background).toEqual({
      inner: '#a9bac2',
      outer: '#a9bac2',
      explicit: true,
    });
    expect(manifest.settings).toEqual({ ...EXPECTED_SETTINGS, background: '#a9bac2' });
    expect(manifest.stats.backgroundPixels).toBe(54179);
    expect(manifest.stats.linePixels).toBe(6096);
    expect(manifest.stats.rawComponents).toBe(9);
    expect(manifest.stats.keptComponents).toBe(5);
    expect(manifest.stats.droppedComponents).toBe(4);
    expect(manifest.stats.droppedByReason).toEqual({
      textBand: 1,
      rule: 1,
      small: 1,
      frame: 1,
      edge: 0,
    });
    expect(manifest.stats.pocketCount).toBe(0);
    expect(manifest.stats.pocketPixels).toBe(0);
    expect(manifest.stats.objectCount).toBe(4);
    expect(manifest.stats.multiPartObjects).toBe(1);
    expect(manifest.count).toBe(4);
    expect(manifest.sprites[2]).toEqual({
      name: 'sprite-003',
      file: 'sprite-003.png',
      x: 52,
      y: 104,
      width: 22,
      height: 22,
      paddedWidth: 26,
      paddedHeight: 26,
      area: 288,
      parts: 1,
    });
  });

  it('maps --no-lines, --no-text, and --no-pockets to extract options', async () => {
    writeSheet(dir);

    const noLines = await run(['sheet.png', '-o', 'no-lines', '--no-lines'], dir);
    expect(noLines.code).toBe(0);
    expect(noLines.stderr).toBe('');
    const noLinesManifest = readManifest(path.join(dir, 'no-lines'));
    expect(noLinesManifest.settings.removeLines).toBe(false);
    expect(noLinesManifest.stats.backgroundPixels).toBe(51823);
    expect(noLinesManifest.stats.linePixels).toBe(0);
    expect(noLinesManifest.stats.rawComponents).toBe(11);
    expect(noLinesManifest.stats.keptComponents).toBe(5);
    expect(noLinesManifest.stats.droppedByReason).toEqual({
      textBand: 1,
      rule: 1,
      small: 1,
      frame: 3,
      edge: 0,
    });
    expect(noLinesManifest.count).toBe(4);
    expect(noLinesManifest.sprites).toEqual(EXPECTED_SPRITES);

    const noText = await run(['sheet.png', '-o', 'no-text', '--no-text'], dir);
    expect(noText.code).toBe(0);
    expect(noText.stderr).toBe('');
    const noTextManifest = readManifest(path.join(dir, 'no-text'));
    expect(noTextManifest.settings.removeText).toBe(false);
    expect(noTextManifest.stats.textBands).toEqual([]);
    expect(noTextManifest.stats.droppedByReason).toEqual({
      textBand: 0,
      rule: 1,
      small: 1,
      frame: 2,
      edge: 0,
    });
    expect(noTextManifest.stats.keptComponents).toBe(5);
    expect(noTextManifest.stats.objectCount).toBe(4);
    expect(noTextManifest.sprites).toEqual(EXPECTED_SPRITES);

    const noPockets = await run(['sheet.png', '-o', 'no-pockets', '--no-pockets'], dir);
    expect(noPockets.code).toBe(0);
    expect(noPockets.stderr).toBe('');
    const noPocketsManifest = readManifest(path.join(dir, 'no-pockets'));
    expect(noPocketsManifest.settings.removePockets).toBe(false);
    expect(noPocketsManifest.stats.pocketCount).toBe(0);
    expect(noPocketsManifest.stats.pocketPixels).toBe(0);
    expect(noPocketsManifest.stats.objectCount).toBe(4);
    expect(noPocketsManifest.sprites[2]).toEqual({
      name: 'sprite-003',
      file: 'sprite-003.png',
      x: 52,
      y: 104,
      width: 22,
      height: 22,
      paddedWidth: 26,
      paddedHeight: 26,
      area: 484,
      parts: 1,
    });
    const ring = readPngFile(path.join(dir, 'no-pockets', 'sprite-003.png'));
    expect(getPixel(ring, 12, 12)).toEqual(BG);
  });

  it('switches between sheet and scene pipelines with --scene and --no-scene', async () => {
    writeSheet(dir);
    writePngFile(path.join(dir, 'scene.png'), makeScene());

    const auto = await run(
      ['scene.png', '-o', 'scene-auto', '--overlay', '--contact-sheet', '--json'],
      dir,
    );
    expect(auto.code).toBe(0);
    expect(auto.stderr).toBe('');
    const autoSummary = JSON.parse(auto.stdout) as ExtractSummary;
    const autoEntry = autoSummary.outputs[0]!;
    expect(autoEntry.mode).toBe('scene');
    expect(autoEntry.count).toBe(3);
    expect(autoEntry.stats.backdropPixels).toBe(10783);
    expect(autoEntry.overlay).toBe(path.join(dir, 'scene-auto', 'overlay.png'));
    const autoManifest = readManifest(path.join(dir, 'scene-auto'));
    expect(autoManifest.mode).toBe('scene');
    expect(autoManifest.settings.scene).toBe('auto');
    expect(autoManifest.background).toEqual({
      inner: '#74bcfa',
      outer: '#64b4fa',
      explicit: false,
    });
    expect(existsSync(path.join(dir, 'scene-auto', 'contact-sheet.png'))).toBe(true);
    const overlay = readPngFile(path.join(dir, 'scene-auto', 'overlay.png'));
    expect(getPixel(overlay, 0, 0)).toEqual(MAGENTA);
    expect(getPixel(overlay, 95, 22)).toEqual(AMBER);
    expect(getPixel(overlay, 240, 20)).toEqual([244, 248, 252, 255]);

    const off = await run(['scene.png', '-o', 'scene-off', '--no-scene'], dir);
    expect(off.code).toBe(0);
    expect(off.stderr).toBe('');
    expect(off.stdout).toContain('scene.png -> scene-off: 4 sprites (320x200,');
    expect(off.stdout).not.toContain('scene mode');
    const offManifest = readManifest(path.join(dir, 'scene-off'));
    expect(offManifest.mode).toBe('sheet');
    expect(offManifest.settings.scene).toBe('off');

    const forced = await run(['sheet.png', '-o', 'forced', '--scene'], dir);
    expect(forced.code).toBe(0);
    expect(forced.stderr).toBe('');
    expect(forced.stdout).toContain('sheet.png -> forced: 1 sprite (300x200,');
    expect(forced.stdout).toContain('scene mode');
    const forcedManifest = readManifest(path.join(dir, 'forced'));
    expect(forcedManifest.mode).toBe('scene');
    expect(forcedManifest.settings.scene).toBe('force');

    const sheetRun = await run(['sheet.png', '-o', 'sheet-default'], dir);
    expect(sheetRun.code).toBe(0);
    expect(readManifest(path.join(dir, 'sheet-default')).mode).toBe('sheet');
  });

  it('deduplicates repeated inputs and treats a single input with -o as one job', async () => {
    writeSheet(dir);
    const result = await run(['sheet.png', './sheet.png', '-o', 'out'], dir);
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toContain(
      'sheet.png -> out: 4 sprites (300x200, background #a9bac2, 9 raw / 5 kept components, 1 pocket removed)',
    );
    expect(existsSync(path.join(dir, 'out', 'manifest.json'))).toBe(true);
    expect(existsSync(path.join(dir, 'out', 'sheet-sprites'))).toBe(false);
  });

  it('expands directories and globs, sorts inputs naturally, and writes batch output', async () => {
    const sheets = ensureDir(path.join(dir, 'sheets'));
    writePngFile(path.join(sheets, 'sheet-10.png'), makeAssetSheet());
    writePngFile(path.join(sheets, 'sheet-2.png'), makeAssetSheet());
    writeFileSync(path.join(sheets, 'notes.txt'), 'not an image');
    const nested = ensureDir(path.join(sheets, 'nested'));
    writePngFile(path.join(nested, 'extra.png'), makeAssetSheet());

    // A directory input with several PNGs becomes a batch and requires -o.
    const noOutput = await run(['sheets'], dir);
    expect(noOutput.code).toBe(1);
    expect(noOutput.stdout).toBe('');
    expect(noOutput.stderr).toBe(
      'sprite-lift: error: An output directory is required for multiple inputs (use -o <dir>).\n',
    );

    const batch = await run(['sheets', '-o', 'out', '--json'], dir);
    expect(batch.code).toBe(0);
    expect(batch.stderr).toBe('');
    const batchSummary = JSON.parse(batch.stdout) as ExtractSummary;
    expect(batchSummary.outputs.map((entry) => path.basename(entry.input))).toEqual([
      'sheet-2.png',
      'sheet-10.png',
    ]);
    expect(batchSummary.outputs.map((entry) => path.basename(entry.outputDir))).toEqual([
      'sheet-2-sprites',
      'sheet-10-sprites',
    ]);
    for (const entry of batchSummary.outputs) {
      expect(entry.input).toBe(path.join(dir, 'sheets', path.basename(entry.input)));
      expect(entry.outputDir).toBe(path.join(dir, 'out', path.basename(entry.outputDir)));
      expect(entry.manifest).toBe(path.join(entry.outputDir, 'manifest.json'));
      expect(entry.count).toBe(4);
      expect(existsSync(entry.manifest!)).toBe(true);
      expect(existsSync(path.join(entry.outputDir, 'sprite-004.png'))).toBe(true);
    }

    const glob = await run(['sheets/*.png', '-o', 'glob-out', '--json'], dir);
    expect(glob.code).toBe(0);
    expect(glob.stderr).toBe('');
    const globSummary = JSON.parse(glob.stdout) as ExtractSummary;
    expect(globSummary.outputs.map((entry) => path.basename(entry.input))).toEqual([
      'sheet-2.png',
      'sheet-10.png',
    ]);

    const deep = await run(['sheets/**/*.png', '-o', 'deep-out', '--json'], dir);
    expect(deep.code).toBe(0);
    expect(deep.stderr).toBe('');
    const deepSummary = JSON.parse(deep.stdout) as ExtractSummary;
    expect(deepSummary.outputs.map((entry) => path.basename(entry.input))).toEqual([
      'extra.png',
      'sheet-2.png',
      'sheet-10.png',
    ]);
    expect(deepSummary.outputs.map((entry) => path.basename(entry.outputDir))).toEqual([
      'extra-sprites',
      'sheet-2-sprites',
      'sheet-10-sprites',
    ]);

    const dup1 = ensureDir(path.join(dir, 'dup1'));
    const dup2 = ensureDir(path.join(dir, 'dup2'));
    writePngFile(path.join(dup1, 'same.png'), makeAssetSheet());
    writePngFile(path.join(dup2, 'same.png'), makeAssetSheet());
    const collision = await run(['dup1', 'dup2', '-o', 'dup-out'], dir);
    expect(collision.code).toBe(1);
    expect(collision.stdout).toBe('');
    expect(collision.stderr).toContain(
      'Multiple inputs map to the same output directory "same-sprites".',
    );
  });

  it('rejects invalid option values before reading inputs', async () => {
    const invalidCases: Array<[string[], string]> = [
      [
        ['sheet.png', '--prefix', 'bad prefix'],
        'Invalid --prefix "bad prefix": expected letters, digits, "_" or "-", starting with a letter or digit.',
      ],
      [
        ['sheet.png', '--background', 'teal'],
        'Invalid --background "teal": expected a hex color such as "#a9bac2".',
      ],
      [
        ['sheet.png', '--inner-tolerance', 'abc'],
        'Invalid --inner-tolerance "abc": expected a number >= 0.',
      ],
      [
        ['sheet.png', '--outer-tolerance', '1e2'],
        'Invalid --outer-tolerance "1e2": expected a number >= 0.',
      ],
      [
        ['sheet.png', '--min-area', '1.5'],
        'Invalid --min-area "1.5": expected an integer >= 0.',
      ],
      [
        ['sheet.png', '--group', 'bogus'],
        'Invalid --group "bogus": expected one of satellite, bbox, gap, none.',
      ],
      [
        ['sheet.png', '--group-gap', 'x'],
        'Invalid --group-gap "x": expected an integer >= 0.',
      ],
      [
        ['sheet.png', '--padding', '1.5'],
        'Invalid --padding "1.5": expected an integer >= 0.',
      ],
      [
        ['sheet.png', '--min-background-area', '-1'],
        'Invalid --min-background-area "-1": expected an integer >= 0.',
      ],
      [
        ['sheet.png', '--line-length', '0'],
        'Invalid --line-length "0": expected an integer >= 1.',
      ],
      [
        ['sheet.png', '--line-band-fraction', '2'],
        'Invalid --line-band-fraction "2": expected a number between 0 and 1.',
      ],
      [
        ['sheet.png', '--pocket-min-side', '0'],
        'Invalid --pocket-min-side "0": expected an integer >= 1.',
      ],
      [
        ['sheet.png', '--pocket-min-fill', '1.5'],
        'Invalid --pocket-min-fill "1.5": expected a number between 0 and 1.',
      ],
      [
        ['sheet.png', '--pocket-average-tolerance', 'abc'],
        'Invalid --pocket-average-tolerance "abc": expected a number >= 0.',
      ],
      [
        ['sheet.png', '--satellite-ratio', '-0.1'],
        'Invalid --satellite-ratio "-0.1": expected a number between 0 and 1.',
      ],
      [
        ['sheet.png', '--contact-cell-size', '2'],
        'Invalid --contact-cell-size "2": expected an integer >= 3.',
      ],
      [
        ['sheet.png', '--contact-columns', '0'],
        'Invalid --contact-columns "0": expected an integer >= 1.',
      ],
      [
        ['sheet.png', '--contact-gap', '-1'],
        'Invalid --contact-gap "-1": expected an integer >= 0.',
      ],
    ];

    for (const [args, message] of invalidCases) {
      const result = await run(args, dir);
      expect(result.code, args.join(' ')).toBe(1);
      expect(result.stdout, args.join(' ')).toBe('');
      expect(result.stderr, args.join(' ')).toBe(`sprite-lift: error: ${message}\n`);
    }
  });

  it('reports input, output, and JSON errors with exit code 1', async () => {
    writeSheet(dir);
    writeFileSync(path.join(dir, 'notes.txt'), 'not an image');
    ensureDir(path.join(dir, 'empty'));

    const cases: Array<[string[], string]> = [
      [['missing.png'], 'Input file or directory not found: "missing.png".'],
      [['notes.txt'], 'Unsupported input "notes.txt": sprite-lift accepts PNG files only.'],
      [['empty'], 'No PNG files found in directory "empty".'],
      [['none/*.png'], 'No PNG files matched pattern "none/*.png".'],
      [[''], 'Input path must not be empty.'],
      [['sheet.png', '-o', 'out.png'], 'Output must be a directory (received "out.png").'],
      [['sheet.png', '-o', 'notes.txt'], 'Output must be a directory (received "notes.txt").'],
    ];
    for (const [args, message] of cases) {
      const result = await run(args, dir);
      expect(result.code, args.join(' ')).toBe(1);
      expect(result.stdout, args.join(' ')).toBe('');
      expect(result.stderr, args.join(' ')).toBe(`sprite-lift: error: ${message}\n`);
    }

    // Default output folder already exists as a file.
    writeFileSync(path.join(dir, 'sheet-sprites'), 'occupied');
    const occupied = await run(['sheet.png'], dir);
    expect(occupied.code).toBe(1);
    expect(occupied.stderr).toBe(
      'sprite-lift: error: Output path "sheet-sprites" exists and is not a directory.\n',
    );

    // Commander argument and syntax errors.
    const missingInput = await run([], dir);
    expect(missingInput.code).toBe(1);
    expect(missingInput.stdout).toBe('');
    expect(missingInput.stderr).toContain('missing required argument');
    const unknownOption = await run(['--bogus'], dir);
    expect(unknownOption.code).toBe(1);
    expect(unknownOption.stderr).toContain('unknown option');
    const missingValue = await run(['sheet.png', '-o'], dir);
    expect(missingValue.code).toBe(1);
    expect(missingValue.stderr).toContain('argument missing');

    // Errors are emitted as JSON on stdout when --json is present.
    const missing = await run(['missing.png', '--json'], dir);
    expect(missing.code).toBe(1);
    expect(missing.stderr).toBe('');
    expect(JSON.parse(missing.stdout)).toEqual({
      ok: false,
      error: 'Input file or directory not found: "missing.png".',
    });

    const invalidOption = await run(['sheet.png', '--group', 'bogus', '--json'], dir);
    expect(invalidOption.code).toBe(1);
    expect(invalidOption.stderr).toBe('');
    expect(JSON.parse(invalidOption.stdout)).toEqual({
      ok: false,
      error: 'Invalid --group "bogus": expected one of satellite, bbox, gap, none.',
    });
  });
});
