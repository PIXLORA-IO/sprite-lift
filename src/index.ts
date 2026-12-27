export * from './types';
export { VERSION } from './version';

export {
  decodePng,
  encodePng,
  readPngFile,
  writePngFile,
} from './io/png';

export { extractSprites } from './core/extract';

export {
  detectBackground,
  isTransparencyBackedBackground,
  isTransparentCanvas,
} from './core/background';

export { detectLines } from './core/lines';

export {
  computeHsvPlanes,
  rgbToHsv,
  colorDistance,
  squaredDistanceToColor,
} from './core/color';
export type { Hsv, HsvPlanes } from './core/color';

export { dilateMask, labelComponents } from './core/components';

export {
  computeBrightFractions,
  dropReasonKey,
  filterComponents,
} from './core/filter';
export type { FilterOptions, FilterResult, RawComponent } from './core/filter';

export { findPockets } from './core/pockets';
export type { PocketOptions, PocketResult } from './core/pockets';

export { groupComponents } from './core/group';
export type { ComponentGroup, GroupComponent, GroupOptions } from './core/group';

export { centerY, readingOrder } from './core/order';
export type { OrderableItem } from './core/order';

export {
  DEFAULT_CONTACT_CELL_SIZE,
  DEFAULT_CONTACT_GAP,
  buildContactSheet,
  renderOverlay,
  renderSceneOverlay,
} from './core/render';

export {
  DEFAULT_EXTRACT_OPTIONS,
  GROUP_MODES,
  SCENE_MODES,
  resolveExtractOptions,
} from './core/options';

export {
  SCENE_AUTO_TRIGGER_SHARE,
  boxBlurMask,
  closeEllipse7x7,
  closeMaskSquare,
  extractScene,
  fillHoles,
  floodBackground,
  gaussianBlur,
  isSceneDominant,
} from './core/scene';

export {
  TRANSPARENT_ALPHA_THRESHOLD,
  assertRgbaImage,
  cloneImage,
  createImage,
  formatHexColor,
  isHexColor,
  normalizeColor,
  normalizeColorValue,
  parseColorOption,
  parseHexColor,
} from './core/utils';
