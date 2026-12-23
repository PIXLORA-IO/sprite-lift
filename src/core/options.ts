import type {
  ExtractOptions,
  GroupMode,
  ResolvedExtractOptions,
  SceneMode,
} from '../types';
import {
  assertBoolean,
  assertInteger,
  assertNumber,
  normalizeColorValue,
} from './utils';

export const GROUP_MODES: readonly GroupMode[] = ['satellite', 'bbox', 'gap', 'none'];

export const SCENE_MODES: readonly SceneMode[] = ['auto', 'off', 'force'];

const PREFIX_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

export const DEFAULT_EXTRACT_OPTIONS: Readonly<ResolvedExtractOptions> = Object.freeze({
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
});

export function resolveExtractOptions(
  options: ExtractOptions = {},
  defaults: Readonly<ResolvedExtractOptions> = DEFAULT_EXTRACT_OPTIONS,
): ResolvedExtractOptions {
  if (options === null || typeof options !== 'object') {
    throw new TypeError('options must be an object.');
  }

  const background =
    options.background === undefined
      ? defaults.background === null
        ? null
        : { ...defaults.background }
      : normalizeColorValue(options.background, 'background');

  const group = options.group ?? defaults.group;
  if (!GROUP_MODES.includes(group)) {
    throw new RangeError(
      `group must be one of ${GROUP_MODES.join(', ')} (received ${String(group)}).`,
    );
  }

  const namePrefix = options.namePrefix ?? defaults.namePrefix;
  if (typeof namePrefix !== 'string') {
    throw new TypeError(`namePrefix must be a string (received ${typeof namePrefix}).`);
  }
  const trimmedPrefix = namePrefix.trim();
  if (!PREFIX_PATTERN.test(trimmedPrefix)) {
    throw new RangeError(
      `namePrefix must start with a letter or digit and contain only letters, digits, "_" or "-" (received "${namePrefix}").`,
    );
  }

  const scene = options.scene ?? defaults.scene;
  if (!SCENE_MODES.includes(scene)) {
    throw new RangeError(
      `scene must be one of ${SCENE_MODES.join(', ')} (received ${String(scene)}).`,
    );
  }

  return {
    background,
    innerTolerance: assertNumber(
      options.innerTolerance ?? defaults.innerTolerance,
      'innerTolerance',
      0,
    ),
    outerTolerance: assertNumber(
      options.outerTolerance ?? defaults.outerTolerance,
      'outerTolerance',
      0,
    ),
    minBackgroundArea: assertInteger(
      options.minBackgroundArea ?? defaults.minBackgroundArea,
      'minBackgroundArea',
      0,
    ),
    lineLength: assertInteger(options.lineLength ?? defaults.lineLength, 'lineLength', 1),
    lineBandFraction: assertNumber(
      options.lineBandFraction ?? defaults.lineBandFraction,
      'lineBandFraction',
      0,
      1,
    ),
    removeLines: assertBoolean(options.removeLines ?? defaults.removeLines, 'removeLines'),
    removeText: assertBoolean(options.removeText ?? defaults.removeText, 'removeText'),
    removePockets: assertBoolean(
      options.removePockets ?? defaults.removePockets,
      'removePockets',
    ),
    pocketTolerance: assertNumber(
      options.pocketTolerance ?? defaults.pocketTolerance,
      'pocketTolerance',
      0,
    ),
    pocketAverageTolerance: assertNumber(
      options.pocketAverageTolerance ?? defaults.pocketAverageTolerance,
      'pocketAverageTolerance',
      0,
    ),
    pocketMinArea: assertInteger(
      options.pocketMinArea ?? defaults.pocketMinArea,
      'pocketMinArea',
      0,
    ),
    pocketMinSide: assertInteger(
      options.pocketMinSide ?? defaults.pocketMinSide,
      'pocketMinSide',
      1,
    ),
    pocketMinFill: assertNumber(
      options.pocketMinFill ?? defaults.pocketMinFill,
      'pocketMinFill',
      0,
      1,
    ),
    pocketMaxAspect: assertNumber(
      options.pocketMaxAspect ?? defaults.pocketMaxAspect,
      'pocketMaxAspect',
      0,
    ),
    minArea: assertInteger(options.minArea ?? defaults.minArea, 'minArea', 0),
    group,
    groupGap: assertInteger(options.groupGap ?? defaults.groupGap, 'groupGap', 0),
    satelliteRatio: assertNumber(
      options.satelliteRatio ?? defaults.satelliteRatio,
      'satelliteRatio',
      0,
      1,
    ),
    satelliteBboxGap: assertInteger(
      options.satelliteBboxGap ?? defaults.satelliteBboxGap,
      'satelliteBboxGap',
      0,
    ),
    satellitePixelDistance: assertNumber(
      options.satellitePixelDistance ?? defaults.satellitePixelDistance,
      'satellitePixelDistance',
      0,
    ),
    padding: assertInteger(options.padding ?? defaults.padding, 'padding', 0),
    namePrefix: trimmedPrefix,
    scene,
  };
}
