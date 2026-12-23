export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface RGBA extends RGB {
  a: number;
}

/**
 * Row-major, 8-bit RGBA image buffer. Every pixel occupies four consecutive
 * bytes (red, green, blue, alpha); the array length is always width * height * 4.
 */
export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export type ColorValue = string | RGB;

export type GroupMode = 'satellite' | 'bbox' | 'gap' | 'none';

/** Scene segmentation mode: "auto" switches to scene mode when one foreground component dominates the frame, "off" uses the flat-sheet pipeline only, and "force" always runs scene mode. */
export type SceneMode = 'auto' | 'off' | 'force';

/** Extraction pipeline that produced a result. */
export type ExtractMode = 'sheet' | 'scene';

export interface ExtractOptions {
  /**
   * Explicit background color (#rgb, #rrggbb, or { r, g, b }). When omitted,
   * the inner sheet background and outer margin color are detected
   * automatically from the image.
   */
  background?: ColorValue;
  /** Max RGB distance from the inner background center. Defaults to 26. */
  innerTolerance?: number;
  /** Max RGB distance from the outer margin center. Defaults to 28. */
  outerTolerance?: number;
  /** Background components smaller than this many pixels are ignored. Defaults to 300. */
  minBackgroundArea?: number;
  /** Minimum run length for grid/frame line detection. Defaults to 41. */
  lineLength?: number;
  /** Fraction of columns/rows a line band must cover. Defaults to 0.2. */
  lineBandFraction?: number;
  /** Remove detected grid lines, separators, and the decorative frame. Defaults to true. */
  removeLines?: boolean;
  /** Remove title banners, label pills, text, and thin bright rules. Defaults to true. */
  removeText?: boolean;
  /** Remove enclosed background-colored pockets from sprites. Defaults to true. */
  removePockets?: boolean;
  /** Max RGB distance from the inner background for pocket candidates. Defaults to 22. */
  pocketTolerance?: number;
  /** Max mean RGB distance of a kept pocket. Defaults to 14.5. */
  pocketAverageTolerance?: number;
  /** Minimum area of a removed pocket. Defaults to 24. */
  pocketMinArea?: number;
  /** Minimum width and height of a removed pocket. Defaults to 5. */
  pocketMinSide?: number;
  /** Minimum area / bounding-box-area ratio of a removed pocket. Defaults to 0.4. */
  pocketMinFill?: number;
  /** Maximum width / height ratio of a removed pocket. Defaults to 4. */
  pocketMaxAspect?: number;
  /** Components smaller than this many pixels are dropped. Defaults to 80. */
  minArea?: number;
  /** How separate components are grouped into one sprite. Defaults to "satellite". */
  group?: GroupMode;
  /** Max bounding-box gap for "gap" grouping. Defaults to 0. */
  groupGap?: number;
  /** Max area ratio (small / big) for "satellite" grouping. Defaults to 0.25. */
  satelliteRatio?: number;
  /** Max bounding-box gap for "satellite" grouping. Defaults to 2. */
  satelliteBboxGap?: number;
  /** Max pixel-to-pixel distance for "satellite" grouping. Defaults to 5. */
  satellitePixelDistance?: number;
  /** Transparent padding added around each cutout. Defaults to 2. */
  padding?: number;
  /** Filename prefix for extracted sprites. Defaults to "sprite". */
  namePrefix?: string;
  /**
   * Scene segmentation mode. "auto" switches to scene mode when the largest
   * foreground component covers a large share of the frame, "off" forces the
   * flat-sheet pipeline, and "force" always runs scene mode. Defaults to "auto".
   */
  scene?: SceneMode;
}

export interface ResolvedExtractOptions {
  background: RGB | null;
  innerTolerance: number;
  outerTolerance: number;
  minBackgroundArea: number;
  lineLength: number;
  lineBandFraction: number;
  removeLines: boolean;
  removeText: boolean;
  removePockets: boolean;
  pocketTolerance: number;
  pocketAverageTolerance: number;
  pocketMinArea: number;
  pocketMinSide: number;
  pocketMinFill: number;
  pocketMaxAspect: number;
  minArea: number;
  group: GroupMode;
  groupGap: number;
  satelliteRatio: number;
  satelliteBboxGap: number;
  satellitePixelDistance: number;
  padding: number;
  namePrefix: string;
  scene: SceneMode;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExtractedSprite {
  /** 1-based reading-order index. */
  index: number;
  /** Generated sprite name, for example "sprite-001". */
  name: string;
  /** Tight bounding box in source-sheet coordinates. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Number of opaque pixels in the cutout (after pocket removal). */
  area: number;
  /** Number of source components merged into this sprite. */
  parts: number;
  /** Padded RGBA cutout; transparent pixels are zeroed. */
  image: RgbaImage;
}

export interface LineBand {
  /** First band index (inclusive, 0-based). */
  start: number;
  /** Last band index (inclusive, 0-based). */
  end: number;
}

export interface BackgroundInfo {
  inner: RGB;
  outer: RGB;
  explicit: boolean;
}

/** Per-pixel removal classification used to render the QA overlay. */
export const PIXEL_KEEP = 0;
export const PIXEL_BACKGROUND = 1;
export const PIXEL_GRID = 2;
export const PIXEL_DROPPED = 3;
export const PIXEL_POCKET = 4;

export type DropReason = 'text-band' | 'rule' | 'small' | 'frame' | 'edge';

export interface DroppedCounts {
  textBand: number;
  rule: number;
  small: number;
  frame: number;
  edge: number;
}

export interface ExtractStats {
  backgroundPixels: number;
  linePixels: number;
  rawComponents: number;
  keptComponents: number;
  droppedComponents: number;
  droppedByReason: DroppedCounts;
  pocketCount: number;
  pocketPixels: number;
  objectCount: number;
  multiPartObjects: number;
  verticalLineBands: LineBand[];
  horizontalLineBands: LineBand[];
  textBands: Rect[];
  /** Foreground pixels left unclaimed by any cutout in scene mode (0 for sheets). */
  backdropPixels: number;
}

export interface ExtractInfo {
  width: number;
  height: number;
  background: BackgroundInfo;
  /** Pipeline that produced this result: "sheet" or "scene". */
  mode: ExtractMode;
  options: ResolvedExtractOptions;
  stats: ExtractStats;
}

export interface ExtractResult {
  sprites: ExtractedSprite[];
  info: ExtractInfo;
  /**
   * Opaque QA overlay in source coordinates: background and grid/frame lines
   * are magenta, dropped chrome is amber, and removed pockets are cyan. In
   * scene mode the unclaimed backdrop is amber and kept objects stay untouched.
   */
  overlay: RgbaImage;
}

export interface DetectBackgroundOptions {
  background?: ColorValue;
  innerTolerance?: number;
  outerTolerance?: number;
  minBackgroundArea?: number;
}

export interface BackgroundDetection {
  inner: RGB;
  outer: RGB;
  explicit: boolean;
  /** 1 where the pixel belongs to the detected background (inner + outer margin). */
  mask: Uint8Array;
}

export interface DetectLinesOptions {
  lineLength?: number;
  lineBandFraction?: number;
}

export interface LineDetection {
  /** 1 where a pixel belongs to a detected grid line, separator, or frame line. */
  mask: Uint8Array;
  vBands: LineBand[];
  hBands: LineBand[];
  frameVBands: LineBand[];
  frameHBands: LineBand[];
}

export interface ComponentStat {
  label: number;
  x: number;
  y: number;
  width: number;
  height: number;
  area: number;
}

export interface LabelComponentsOptions {
  connectivity?: 4 | 8;
}

export interface ComponentLabeling {
  width: number;
  height: number;
  count: number;
  /** Per-pixel label (0 = background, 1..count = component label). */
  labels: Int32Array;
  /** stats[label] holds the bounding box and area for that component. */
  stats: ComponentStat[];
}

export interface ContactSheetOptions {
  /** Number of columns. Defaults to ceil(sqrt(sprite count)). */
  columns?: number;
  /** Width and height of one sprite cell. Defaults to 200. */
  cellSize?: number;
  /** Spacing around and between cells. Defaults to 8. */
  gap?: number;
  /** Sheet background (gutter) color. Defaults to "#12161d". */
  background?: ColorValue;
  /** Cell background color. Defaults to "#1c222c". */
  cellBackground?: ColorValue;
}
