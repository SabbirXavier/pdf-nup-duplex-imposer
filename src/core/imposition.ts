export const A4_LONG_MM = 297;
export const A4_SHORT_MM = 210;
export const A4_LANDSCAPE_WIDTH_MM = A4_LONG_MM;
export const A4_LANDSCAPE_HEIGHT_MM = A4_SHORT_MM;
export const PT_PER_MM = 72 / 25.4;

export const A4_LANDSCAPE_WIDTH_PT = A4_LANDSCAPE_WIDTH_MM * PT_PER_MM;
export const A4_LANDSCAPE_HEIGHT_PT = A4_LANDSCAPE_HEIGHT_MM * PT_PER_MM;

export const MAX_GRID_DIMENSION = 8;

export type MarginSide = 'top' | 'bottom' | 'left' | 'right';
export type SpacingField = 'columnGap' | 'rowGap';
export type SheetSide = 'front' | 'back';
export type ExportMode = 'combined' | 'fronts' | 'backs';
export type CombinedOrder = 'interleaved' | 'grouped';
export type PaperOrientation = 'landscape' | 'portrait';
export type QuadrantRotation = 0 | 90 | 180 | 270;
export type ImpositionKind = 'grid' | 'booklet';
export type BookletDuplexMode = 'short-edge' | 'long-edge';

export interface BookletOptions {
  duplexMode: BookletDuplexMode;
  drawFoldMarks: boolean;
}

export const DEFAULT_BOOKLET_OPTIONS: Readonly<BookletOptions> = {
  duplexMode: 'short-edge',
  drawFoldMarks: false,
};

export const BOOKLET_SLOT_WIDTH_MM = A4_LANDSCAPE_WIDTH_MM / 2;
export const BOOKLET_SLOT_HEIGHT_MM = A4_LANDSCAPE_HEIGHT_MM;

export interface GridConfig {
  columns: number;
  rows: number;
}

export const DEFAULT_GRID_CONFIG: Readonly<GridConfig> = {
  columns: 4,
  rows: 2,
};

export interface GridPreset {
  id: string;
  columns: number;
  rows: number;
  label: string;
  nUpLabel: string;
}

export const GRID_PRESETS: readonly GridPreset[] = [
  { id: '1x2', columns: 1, rows: 2, label: '1 × 2', nUpLabel: '2-UP' },
  { id: '2x2', columns: 2, rows: 2, label: '2 × 2', nUpLabel: '4-UP' },
  { id: '2x3', columns: 2, rows: 3, label: '2 × 3', nUpLabel: '6-UP' },
  { id: '3x2', columns: 3, rows: 2, label: '3 × 2', nUpLabel: '6-UP' },
  { id: '4x2', columns: 4, rows: 2, label: '4 × 2', nUpLabel: '8-UP' },
  { id: '4x3', columns: 4, rows: 3, label: '4 × 3', nUpLabel: '12-UP' },
  { id: '4x4', columns: 4, rows: 4, label: '4 × 4', nUpLabel: '16-UP' },
];

export interface MarginConfig {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export const DEFAULT_MARGINS_MM: Readonly<MarginConfig> = {
  top: 5,
  bottom: 5,
  left: 5,
  right: 5,
};

export interface SpacingConfig {
  columnGap: number;
  rowGap: number;
}

export const DEFAULT_SPACING_MM: Readonly<SpacingConfig> = {
  columnGap: 0,
  rowGap: 0,
};

export interface GridValidation {
  valid: boolean;
  columns: number;
  rows: number;
  pagesPerSide: number;
  pagesPerSheet: number;
  error: string | null;
}

export interface MarginValidation {
  valid: boolean;
  sheetWidthMm: number;
  sheetHeightMm: number;
  usableWidthMm: number;
  usableHeightMm: number;
  columnGapMm: number;
  rowGapMm: number;
  cellWidthMm: number;
  cellHeightMm: number;
  fieldErrors: Partial<Record<MarginSide, string>>;
  spacingErrors: Partial<Record<SpacingField, string>>;
  summaryError: string | null;
  warning: string | null;
}

export interface CellAssignment {
  row: number;
  col: number;
  cellIndex: number;
  rawPageNumber: number;
  pageNumber: number | null;
}

export interface PhysicalSheetPlan {
  sheetIndex: number; // 0-based (k)
  sheetNumber: number; // 1-based (k + 1)
  startPage: number; // S = pagesPerSheet * k + 1
  columns: number;
  rows: number;
  pagesPerSide: number;
  pagesPerSheet: number;
  front: CellAssignment[];
  back: CellAssignment[];
}

export interface ImpositionSummary {
  originalPages: number;
  physicalSheets: number;
  frontSides: number;
  backSides: number;
  totalImposedPages: number;
  unusedPositions: number;
  pagesPerSide: number;
  pagesPerSheet: number;
}

export interface RectMm {
  x: number;
  yFromTop: number;
  width: number;
  height: number;
}

export interface RectPt {
  x: number;
  yFromBottom: number;
  width: number;
  height: number;
}

export interface CellGeometry {
  row: number;
  col: number;
  index: number;
  mm: RectMm;
  pt: RectPt;
}

export interface SheetGridGeometry {
  orientation: PaperOrientation;
  columns: number;
  rows: number;
  sheetWidthMm: number;
  sheetHeightMm: number;
  sheetWidthPt: number;
  sheetHeightPt: number;
  usableAreaMm: RectMm;
  usableAreaPt: RectPt;
  columnGapMm: number;
  rowGapMm: number;
  cellWidthMm: number;
  cellHeightMm: number;
  cellWidthPt: number;
  cellHeightPt: number;
  cells: CellGeometry[];
}

export interface PlacedBox {
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
}

export interface PdfDrawTransform {
  x: number;
  y: number;
  xScale: number;
  yScale: number;
  rotateDegrees: number;
  placedBoxPt: PlacedBox;
}

export interface ExportFilenames {
  combined: string;
  fronts: string;
  backs: string;
}

export function mmToPt(mm: number): number {
  return mm * PT_PER_MM;
}

export function ptToMm(pt: number): number {
  return pt / PT_PER_MM;
}

export function getSheetDimensionsMm(orientation: PaperOrientation = 'landscape'): {
  widthMm: number;
  heightMm: number;
} {
  return orientation === 'portrait'
    ? { widthMm: A4_SHORT_MM, heightMm: A4_LONG_MM }
    : { widthMm: A4_LONG_MM, heightMm: A4_SHORT_MM };
}

export function validateGridConfig(grid: GridConfig): GridValidation {
  const colsValid =
    Number.isInteger(grid.columns) &&
    grid.columns >= 1 &&
    grid.columns <= MAX_GRID_DIMENSION;
  const rowsValid =
    Number.isInteger(grid.rows) &&
    grid.rows >= 1 &&
    grid.rows <= MAX_GRID_DIMENSION;

  if (!colsValid || !rowsValid) {
    return {
      valid: false,
      columns: Number.isFinite(grid.columns) ? grid.columns : 0,
      rows: Number.isFinite(grid.rows) ? grid.rows : 0,
      pagesPerSide: 0,
      pagesPerSheet: 0,
      error: `Columns and rows must be whole numbers between 1 and ${MAX_GRID_DIMENSION}.`,
    };
  }

  const pagesPerSide = grid.columns * grid.rows;
  return {
    valid: true,
    columns: grid.columns,
    rows: grid.rows,
    pagesPerSide,
    pagesPerSheet: pagesPerSide * 2,
    error: null,
  };
}

export function calculateSheetCount(
  totalPages: number,
  grid: GridConfig = DEFAULT_GRID_CONFIG
): number {
  if (!Number.isFinite(totalPages) || totalPages <= 0) {
    return 0;
  }
  const gridVal = validateGridConfig(grid);
  if (!gridVal.valid) {
    return 0;
  }
  return Math.ceil(totalPages / gridVal.pagesPerSheet);
}

export function summarizeImposition(
  totalPages: number,
  grid: GridConfig = DEFAULT_GRID_CONFIG
): ImpositionSummary {
  const safePages = Math.max(0, Math.floor(totalPages));
  const gridVal = validateGridConfig(grid);
  const pagesPerSide = gridVal.valid ? gridVal.pagesPerSide : 0;
  const pagesPerSheet = gridVal.valid ? gridVal.pagesPerSheet : 0;
  const physicalSheets = calculateSheetCount(safePages, grid);
  const frontSides = physicalSheets;
  const backSides = physicalSheets;
  const totalImposedPages = frontSides + backSides;
  const unusedPositions = physicalSheets * pagesPerSheet - safePages;

  return {
    originalPages: safePages,
    physicalSheets,
    frontSides,
    backSides,
    totalImposedPages,
    unusedPositions,
    pagesPerSide,
    pagesPerSheet,
  };
}

/**
 * Generates the exact 2-Up A5 saddle-stitch booklet imposition plan on A4 Landscape.
 *
 * Total padded pages N = 4 * Ceil(totalPages / 4), sheets S = N / 4, output pages = 2 * S.
 * For output page p = 1..2S:
 *   - Odd p (Front of sheet (p + 1) / 2):  Left = N - p + 1, Right = p
 *   - Even p (Back of sheet p / 2):       Left = p,         Right = N - p + 1
 * Any computed page number > totalPages becomes null (blank white half-sheet).
 */
export function buildBookletPlan(totalPages: number): PhysicalSheetPlan[] {
  if (!Number.isInteger(totalPages) || totalPages <= 0) {
    return [];
  }

  const physicalSheets = Math.ceil(totalPages / 4);
  const paddedPages = physicalSheets * 4;
  const sheets: PhysicalSheetPlan[] = [];

  for (let k = 0; k < physicalSheets; k++) {
    const frontPageNum = 2 * k + 1;
    const backPageNum = 2 * k + 2;

    const frontLeftRaw = paddedPages - frontPageNum + 1;
    const frontRightRaw = frontPageNum;
    const backLeftRaw = backPageNum;
    const backRightRaw = paddedPages - backPageNum + 1;

    sheets.push({
      sheetIndex: k,
      sheetNumber: k + 1,
      startPage: frontPageNum,
      columns: 2,
      rows: 1,
      pagesPerSide: 2,
      pagesPerSheet: 4,
      front: [
        {
          row: 0,
          col: 0,
          cellIndex: 0,
          rawPageNumber: frontLeftRaw,
          pageNumber: frontLeftRaw <= totalPages ? frontLeftRaw : null,
        },
        {
          row: 0,
          col: 1,
          cellIndex: 1,
          rawPageNumber: frontRightRaw,
          pageNumber: frontRightRaw <= totalPages ? frontRightRaw : null,
        },
      ],
      back: [
        {
          row: 0,
          col: 0,
          cellIndex: 0,
          rawPageNumber: backLeftRaw,
          pageNumber: backLeftRaw <= totalPages ? backLeftRaw : null,
        },
        {
          row: 0,
          col: 1,
          cellIndex: 1,
          rawPageNumber: backRightRaw,
          pageNumber: backRightRaw <= totalPages ? backRightRaw : null,
        },
      ],
    });
  }

  return sheets;
}

export function summarizeBooklet(totalPages: number): ImpositionSummary {
  const safePages = Math.max(0, Math.floor(totalPages));
  const physicalSheets = safePages > 0 ? Math.ceil(safePages / 4) : 0;
  const frontSides = physicalSheets;
  const backSides = physicalSheets;
  const pagesPerSide = 2;
  const pagesPerSheet = 4;

  return {
    originalPages: safePages,
    physicalSheets,
    frontSides,
    backSides,
    totalImposedPages: frontSides + backSides,
    unusedPositions: physicalSheets * pagesPerSheet - safePages,
    pagesPerSide,
    pagesPerSheet,
  };
}

/**
 * Exact zero-gutter A4 Landscape (297 x 210 mm) geometry divided into two equal
 * A5 Portrait slots (148.5 x 210 mm each) so A4 inputs scale cleanly by 1/sqrt(2)
 * while preserving original page margins.
 */
export function computeBookletGrid(): SheetGridGeometry {
  const sheetWidthMm = A4_LANDSCAPE_WIDTH_MM;
  const sheetHeightMm = A4_LANDSCAPE_HEIGHT_MM;
  const sheetWidthPt = A4_LANDSCAPE_WIDTH_PT;
  const sheetHeightPt = A4_LANDSCAPE_HEIGHT_PT;
  const cellWidthMm = BOOKLET_SLOT_WIDTH_MM;
  const cellHeightMm = BOOKLET_SLOT_HEIGHT_MM;
  const cellWidthPt = sheetWidthPt / 2;
  const cellHeightPt = sheetHeightPt;

  const cells: CellGeometry[] = [
    {
      row: 0,
      col: 0,
      index: 0,
      mm: { x: 0, yFromTop: 0, width: cellWidthMm, height: cellHeightMm },
      pt: { x: 0, yFromBottom: 0, width: cellWidthPt, height: cellHeightPt },
    },
    {
      row: 0,
      col: 1,
      index: 1,
      mm: { x: cellWidthMm, yFromTop: 0, width: cellWidthMm, height: cellHeightMm },
      pt: { x: cellWidthPt, yFromBottom: 0, width: cellWidthPt, height: cellHeightPt },
    },
  ];

  return {
    orientation: 'landscape',
    columns: 2,
    rows: 1,
    sheetWidthMm,
    sheetHeightMm,
    sheetWidthPt,
    sheetHeightPt,
    usableAreaMm: {
      x: 0,
      yFromTop: 0,
      width: sheetWidthMm,
      height: sheetHeightMm,
    },
    usableAreaPt: {
      x: 0,
      yFromBottom: 0,
      width: sheetWidthPt,
      height: sheetHeightPt,
    },
    columnGapMm: 0,
    rowGapMm: 0,
    cellWidthMm,
    cellHeightMm,
    cellWidthPt,
    cellHeightPt,
    cells,
  };
}

function buildSideCells(
  startPage: number,
  totalPages: number,
  columns: number,
  rows: number,
  side: SheetSide,
  orientation: PaperOrientation
): CellAssignment[] {
  const cells: CellAssignment[] = [];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      let offset: number;
      if (side === 'front') {
        offset = 2 * (row * columns + col);
      } else if (orientation === 'landscape') {
        // Flip over the horizontal 297 mm long edge: top row <-> bottom row.
        const frontRow = rows - 1 - row;
        offset = 2 * (frontRow * columns + col) + 1;
      } else {
        // A4 Portrait: flip over the vertical 297 mm long edge: left col <-> right col.
        const frontCol = columns - 1 - col;
        offset = 2 * (row * columns + frontCol) + 1;
      }

      const rawPageNumber = startPage + offset;
      cells.push({
        row,
        col,
        cellIndex: row * columns + col,
        rawPageNumber,
        pageNumber: rawPageNumber <= totalPages ? rawPageNumber : null,
      });
    }
  }

  return cells;
}

/**
 * Generates the exact N-UP long-edge manual duplex arrangement for any C x R grid.
 *
 * For each sheet k = 0..TotalSheets-1, S = (2 * C * R) * k + 1:
 *   Front(row, col) = S + 2 * (row * C + col)
 *   Back(row, col):
 *     - A4 Landscape (flip over 297 mm horizontal edge): S + 2 * ((R - 1 - row) * C + col) + 1
 *     - A4 Portrait  (flip over 297 mm vertical edge):   S + 2 * (row * C + (C - 1 - col)) + 1
 */
export function buildImpositionPlan(
  totalPages: number,
  grid: GridConfig = DEFAULT_GRID_CONFIG,
  orientation: PaperOrientation = 'landscape'
): PhysicalSheetPlan[] {
  if (!Number.isInteger(totalPages) || totalPages <= 0) {
    return [];
  }

  const gridVal = validateGridConfig(grid);
  if (!gridVal.valid) {
    return [];
  }

  const { columns, rows, pagesPerSide, pagesPerSheet } = gridVal;
  const totalSheets = Math.ceil(totalPages / pagesPerSheet);
  const sheets: PhysicalSheetPlan[] = [];

  for (let k = 0; k < totalSheets; k++) {
    const startPage = pagesPerSheet * k + 1;
    sheets.push({
      sheetIndex: k,
      sheetNumber: k + 1,
      startPage,
      columns,
      rows,
      pagesPerSide,
      pagesPerSheet,
      front: buildSideCells(startPage, totalPages, columns, rows, 'front', orientation),
      back: buildSideCells(startPage, totalPages, columns, rows, 'back', orientation),
    });
  }

  return sheets;
}

export function validateMargins(
  margins: MarginConfig,
  grid: GridConfig = DEFAULT_GRID_CONFIG,
  orientation: PaperOrientation = 'landscape',
  spacing: SpacingConfig = DEFAULT_SPACING_MM
): MarginValidation {
  const { widthMm: sheetWidthMm, heightMm: sheetHeightMm } =
    getSheetDimensionsMm(orientation);

  const fieldErrors: Partial<Record<MarginSide, string>> = {};
  const spacingErrors: Partial<Record<SpacingField, string>> = {};
  const sides: MarginSide[] = ['top', 'bottom', 'left', 'right'];

  for (const side of sides) {
    const value = margins[side];
    if (!Number.isFinite(value)) {
      fieldErrors[side] = 'Enter a valid number in mm.';
    } else if (value < 0) {
      fieldErrors[side] = 'Margin cannot be negative.';
    }
  }

  for (const gapKey of ['columnGap', 'rowGap'] as SpacingField[]) {
    const value = spacing[gapKey];
    if (!Number.isFinite(value)) {
      spacingErrors[gapKey] = 'Enter a valid number in mm.';
    } else if (value < 0) {
      spacingErrors[gapKey] = 'Spacing cannot be negative.';
    }
  }

  const leftOk = fieldErrors.left === undefined;
  const rightOk = fieldErrors.right === undefined;
  const topOk = fieldErrors.top === undefined;
  const bottomOk = fieldErrors.bottom === undefined;
  const colGapOk = spacingErrors.columnGap === undefined;
  const rowGapOk = spacingErrors.rowGap === undefined;

  const usableWidthMm =
    leftOk && rightOk ? sheetWidthMm - margins.left - margins.right : Number.NaN;
  const usableHeightMm =
    topOk && bottomOk ? sheetHeightMm - margins.top - margins.bottom : Number.NaN;

  if (leftOk && rightOk && usableWidthMm <= 0) {
    const msg = `Left + Right must be less than ${sheetWidthMm} mm.`;
    fieldErrors.left = msg;
    fieldErrors.right = msg;
  }

  if (topOk && bottomOk && usableHeightMm <= 0) {
    const msg = `Top + Bottom must be less than ${sheetHeightMm} mm.`;
    fieldErrors.top = msg;
    fieldErrors.bottom = msg;
  }

  const gridVal = validateGridConfig(grid);
  const cols = gridVal.valid ? gridVal.columns : 1;
  const rows = gridVal.valid ? gridVal.rows : 1;
  const totalColGapMm = Math.max(0, cols - 1) * (colGapOk ? spacing.columnGap : 0);
  const totalRowGapMm = Math.max(0, rows - 1) * (rowGapOk ? spacing.rowGap : 0);

  if (leftOk && rightOk && usableWidthMm > 0 && gridVal.valid && cols > 1 && colGapOk) {
    if (usableWidthMm - totalColGapMm <= 0) {
      spacingErrors.columnGap = `${cols - 1} × column spacing must be less than usable width (${usableWidthMm.toFixed(1)} mm).`;
    }
  }

  if (topOk && bottomOk && usableHeightMm > 0 && gridVal.valid && rows > 1 && rowGapOk) {
    if (usableHeightMm - totalRowGapMm <= 0) {
      spacingErrors.rowGap = `${rows - 1} × row spacing must be less than usable height (${usableHeightMm.toFixed(1)} mm).`;
    }
  }

  const valid =
    Object.keys(fieldErrors).length === 0 &&
    Object.keys(spacingErrors).length === 0 &&
    gridVal.valid;
  const cellWidthMm = valid ? (usableWidthMm - totalColGapMm) / gridVal.columns : 0;
  const cellHeightMm = valid ? (usableHeightMm - totalRowGapMm) / gridVal.rows : 0;

  let summaryError: string | null = null;
  if (Object.keys(fieldErrors).length > 0) {
    summaryError =
      Object.values(fieldErrors)[0] ?? 'Enter valid non-negative A4 margins.';
  } else if (Object.keys(spacingErrors).length > 0) {
    summaryError =
      Object.values(spacingErrors)[0] ?? 'Enter valid non-negative cell spacing.';
  } else if (!gridVal.valid) {
    summaryError = gridVal.error;
  }

  let warning: string | null = null;
  if (valid && (cellWidthMm < 12 || cellHeightMm < 12)) {
    warning =
      'Usable cell area is very narrow; pages will scale down substantially.';
  }

  return {
    valid,
    sheetWidthMm,
    sheetHeightMm,
    usableWidthMm: Number.isFinite(usableWidthMm) ? usableWidthMm : 0,
    usableHeightMm: Number.isFinite(usableHeightMm) ? usableHeightMm : 0,
    columnGapMm: colGapOk ? spacing.columnGap : 0,
    rowGapMm: rowGapOk ? spacing.rowGap : 0,
    cellWidthMm,
    cellHeightMm,
    fieldErrors,
    spacingErrors,
    summaryError,
    warning,
  };
}

export function computeCellGrid(
  margins: MarginConfig,
  grid: GridConfig = DEFAULT_GRID_CONFIG,
  orientation: PaperOrientation = 'landscape',
  spacing: SpacingConfig = DEFAULT_SPACING_MM
): SheetGridGeometry {
  const validation = validateMargins(margins, grid, orientation, spacing);
  if (!validation.valid) {
    throw new Error(validation.summaryError ?? 'Invalid sheet layout configuration.');
  }

  const { columns, rows } = grid;
  const { sheetWidthMm, sheetHeightMm, usableWidthMm, usableHeightMm, cellWidthMm, cellHeightMm } =
    validation;

  const sheetWidthPt = mmToPt(sheetWidthMm);
  const sheetHeightPt = mmToPt(sheetHeightMm);
  const leftPt = mmToPt(margins.left);
  const bottomPt = mmToPt(margins.bottom);
  const usableWidthPt = mmToPt(usableWidthMm);
  const usableHeightPt = mmToPt(usableHeightMm);
  const colGapPt = mmToPt(spacing.columnGap);
  const rowGapPt = mmToPt(spacing.rowGap);
  const cellWidthPt = (usableWidthPt - (columns - 1) * colGapPt) / columns;
  const cellHeightPt = (usableHeightPt - (rows - 1) * rowGapPt) / rows;

  const cells: CellGeometry[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const index = row * columns + col;
      const xMm = margins.left + col * (cellWidthMm + spacing.columnGap);
      const yFromTopMm = margins.top + row * (cellHeightMm + spacing.rowGap);

      const xPt = leftPt + col * (cellWidthPt + colGapPt);
      // PDF coordinates start at bottom-left, while row 0 is the top row.
      const yFromBottomPt = bottomPt + (rows - 1 - row) * (cellHeightPt + rowGapPt);

      cells.push({
        row,
        col,
        index,
        mm: {
          x: xMm,
          yFromTop: yFromTopMm,
          width: cellWidthMm,
          height: cellHeightMm,
        },
        pt: {
          x: xPt,
          yFromBottom: yFromBottomPt,
          width: cellWidthPt,
          height: cellHeightPt,
        },
      });
    }
  }

  return {
    orientation,
    columns,
    rows,
    sheetWidthMm,
    sheetHeightMm,
    sheetWidthPt,
    sheetHeightPt,
    usableAreaMm: {
      x: margins.left,
      yFromTop: margins.top,
      width: usableWidthMm,
      height: usableHeightMm,
    },
    usableAreaPt: {
      x: leftPt,
      yFromBottom: bottomPt,
      width: usableWidthPt,
      height: usableHeightPt,
    },
    columnGapMm: spacing.columnGap,
    rowGapMm: spacing.rowGap,
    cellWidthMm,
    cellHeightMm,
    cellWidthPt,
    cellHeightPt,
    cells,
  };
}

/**
 * Fits a visually oriented page proportionally inside a cell and centers it
 * horizontally and vertically without stretching or cropping.
 */
export function computePlacedPageBox(
  sourceVisualWidth: number,
  sourceVisualHeight: number,
  cellWidth: number,
  cellHeight: number,
  cellX = 0,
  cellY = 0
): PlacedBox {
  if (
    !Number.isFinite(sourceVisualWidth) ||
    !Number.isFinite(sourceVisualHeight) ||
    sourceVisualWidth <= 0 ||
    sourceVisualHeight <= 0
  ) {
    throw new Error('Source page dimensions must be positive.');
  }
  if (
    !Number.isFinite(cellWidth) ||
    !Number.isFinite(cellHeight) ||
    cellWidth <= 0 ||
    cellHeight <= 0
  ) {
    throw new Error('Target cell dimensions must be positive.');
  }

  const scale = Math.min(
    cellWidth / sourceVisualWidth,
    cellHeight / sourceVisualHeight
  );
  const width = sourceVisualWidth * scale;
  const height = sourceVisualHeight * scale;
  const x = cellX + (cellWidth - width) / 2;
  const y = cellY + (cellHeight - height) / 2;

  return { x, y, width, height, scale };
}

export function normalizeRotation(angleDegrees: number): QuadrantRotation {
  if (!Number.isFinite(angleDegrees)) {
    return 0;
  }
  const snapped = Math.round(angleDegrees / 90) * 90;
  const normalized = ((snapped % 360) + 360) % 360;
  if (normalized === 90 || normalized === 180 || normalized === 270) {
    return normalized;
  }
  return 0;
}

/**
 * Computes pdf-lib drawPage options so an unrotated embedded Form XObject
 * matches the source page's visual /Rotate orientation while fitting centered
 * inside `cellPt` in bottom-left PDF coordinates.
 */
export function computePdfDrawTransform(
  unrotatedWidthPt: number,
  unrotatedHeightPt: number,
  sourceRotationDeg: number,
  cellPt: RectPt
): PdfDrawTransform {
  const rot = normalizeRotation(sourceRotationDeg);
  const visualWidth = rot === 90 || rot === 270 ? unrotatedHeightPt : unrotatedWidthPt;
  const visualHeight = rot === 90 || rot === 270 ? unrotatedWidthPt : unrotatedHeightPt;

  const placedBoxPt = computePlacedPageBox(
    visualWidth,
    visualHeight,
    cellPt.width,
    cellPt.height,
    cellPt.x,
    cellPt.yFromBottom
  );

  let x = placedBoxPt.x;
  let y = placedBoxPt.y;
  let rotateDegrees = 0;

  if (rot === 90) {
    x = placedBoxPt.x;
    y = placedBoxPt.y + placedBoxPt.height;
    rotateDegrees = -90;
  } else if (rot === 180) {
    x = placedBoxPt.x + placedBoxPt.width;
    y = placedBoxPt.y + placedBoxPt.height;
    rotateDegrees = 180;
  } else if (rot === 270) {
    x = placedBoxPt.x + placedBoxPt.width;
    y = placedBoxPt.y;
    rotateDegrees = 90;
  }

  return {
    x,
    y,
    xScale: placedBoxPt.scale,
    yScale: placedBoxPt.scale,
    rotateDegrees,
    placedBoxPt,
  };
}

export function formatExportFilenames(
  originalFilename: string,
  grid: GridConfig = DEFAULT_GRID_CONFIG,
  impositionKind: ImpositionKind = 'grid'
): ExportFilenames {
  const leaf = originalFilename.split(/[/\\]/).pop() ?? '';
  const withoutExt = leaf.replace(/\.pdf$/i, '').trim();
  const sanitized = withoutExt.replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_').trim();
  const stem = sanitized.length > 0 ? sanitized : 'Document';

  if (impositionKind === 'booklet') {
    return {
      combined: `${stem}_A5_Booklet.pdf`,
      fronts: `${stem}_A5_Booklet_Fronts.pdf`,
      backs: `${stem}_A5_Booklet_Backs.pdf`,
    };
  }

  const nUp = Math.max(1, grid.columns * grid.rows);

  return {
    combined: `${stem}_${nUp}UP_Imposed.pdf`,
    fronts: `${stem}_${nUp}UP_Fronts.pdf`,
    backs: `${stem}_${nUp}UP_Backs.pdf`,
  };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(2)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}
