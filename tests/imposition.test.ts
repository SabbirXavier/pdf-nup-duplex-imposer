import { describe, expect, it } from 'vitest';
import {
  A4_LANDSCAPE_HEIGHT_MM,
  A4_LANDSCAPE_HEIGHT_PT,
  A4_LANDSCAPE_WIDTH_MM,
  A4_LANDSCAPE_WIDTH_PT,
  DEFAULT_MARGINS_MM,
  buildImpositionPlan,
  calculateSheetCount,
  computeCellGrid,
  computePdfDrawTransform,
  computePlacedPageBox,
  formatExportFilenames,
  mmToPt,
  summarizeImposition,
  validateMargins,
} from '../src/core/imposition';

describe('Sheet calculation', () => {
  it('computes Ceiling(TotalPages / 16) matching PRD examples', () => {
    expect(calculateSheetCount(0)).toBe(0);
    expect(calculateSheetCount(1)).toBe(1);
    expect(calculateSheetCount(8)).toBe(1);
    expect(calculateSheetCount(16)).toBe(1);
    expect(calculateSheetCount(17)).toBe(2);
    expect(calculateSheetCount(24)).toBe(2);
    expect(calculateSheetCount(32)).toBe(2);
    expect(calculateSheetCount(50)).toBe(4);
    expect(calculateSheetCount(100)).toBe(7);
  });

  it('summarizes 50-page document counts accurately', () => {
    expect(summarizeImposition(50)).toEqual({
      originalPages: 50,
      physicalSheets: 4,
      frontSides: 4,
      backSides: 4,
      totalImposedPages: 8,
      unusedPositions: 14,
      pagesPerSide: 8,
      pagesPerSheet: 16,
    });
  });
});

describe('8-UP long-edge duplex page arrangement', () => {
  it('matches PRD Section 3.3 for 48 pages (Sheets 1, 2, 3)', () => {
    const plan = buildImpositionPlan(48);
    expect(plan).toHaveLength(3);

    // Sheet 1
    expect(plan[0].startPage).toBe(1);
    expect(plan[0].front.map((c) => c.pageNumber)).toEqual([
      1, 3, 5, 7,
      9, 11, 13, 15,
    ]);
    expect(plan[0].back.map((c) => c.pageNumber)).toEqual([
      10, 12, 14, 16,
      2, 4, 6, 8,
    ]);

    // Sheet 2
    expect(plan[1].startPage).toBe(17);
    expect(plan[1].front.map((c) => c.pageNumber)).toEqual([
      17, 19, 21, 23,
      25, 27, 29, 31,
    ]);
    expect(plan[1].back.map((c) => c.pageNumber)).toEqual([
      26, 28, 30, 32,
      18, 20, 22, 24,
    ]);

    // Sheet 3
    expect(plan[2].startPage).toBe(33);
    expect(plan[2].front.map((c) => c.pageNumber)).toEqual([
      33, 35, 37, 39,
      41, 43, 45, 47,
    ]);
    expect(plan[2].back.map((c) => c.pageNumber)).toEqual([
      42, 44, 46, 48,
      34, 36, 38, 40,
    ]);
  });

  it('leaves trailing unused positions null for a 24-page PDF without duplicating pages', () => {
    const plan = buildImpositionPlan(24);
    expect(plan).toHaveLength(2);

    expect(plan[1].front.map((c) => c.pageNumber)).toEqual([
      17, 19, 21, 23,
      null, null, null, null,
    ]);
    expect(plan[1].back.map((c) => c.pageNumber)).toEqual([
      null, null, null, null,
      18, 20, 22, 24,
    ]);
  });

  it('places every page 1..N exactly once with no duplicates', () => {
    for (const total of [1, 8, 16, 17, 24, 32, 50, 100]) {
      const plan = buildImpositionPlan(total);
      const seen: number[] = [];
      for (const sheet of plan) {
        for (const cell of [...sheet.front, ...sheet.back]) {
          if (cell.pageNumber !== null) {
            seen.push(cell.pageNumber);
          }
        }
      }
      seen.sort((a, b) => a - b);
      expect(seen).toHaveLength(total);
      expect(seen).toEqual(Array.from({ length: total }, (_, i) => i + 1));
    }
  });
});

describe('Custom margin validation and A4 grid geometry', () => {
  it('validates default 5mm margins and computes usable dimensions', () => {
    const res = validateMargins(DEFAULT_MARGINS_MM);
    expect(res.valid).toBe(true);
    expect(res.usableWidthMm).toBe(287);
    expect(res.usableHeightMm).toBe(200);
    expect(res.cellWidthMm).toBe(71.75);
    expect(res.cellHeightMm).toBe(100);
  });

  it('allows zero margins and asymmetric margins', () => {
    expect(validateMargins({ top: 0, bottom: 0, left: 0, right: 0 })).toMatchObject({
      valid: true,
      usableWidthMm: 297,
      usableHeightMm: 210,
    });

    const asym = validateMargins({ top: 10, bottom: 20, left: 15, right: 22 });
    expect(asym.valid).toBe(true);
    expect(asym.usableWidthMm).toBe(260);
    expect(asym.usableHeightMm).toBe(180);
    expect(asym.cellWidthMm).toBe(65);
    expect(asym.cellHeightMm).toBe(90);
  });

  it('rejects negative margins and margins exceeding A4 area', () => {
    expect(validateMargins({ top: -1, bottom: 5, left: 5, right: 5 }).valid).toBe(false);
    expect(validateMargins({ top: 105, bottom: 105, left: 5, right: 5 }).valid).toBe(false);
    expect(validateMargins({ top: 5, bottom: 5, left: 200, right: 97 }).valid).toBe(false);
    expect(validateMargins({ top: Number.NaN, bottom: 5, left: 5, right: 5 }).valid).toBe(false);
  });

  it('maps Row 1 to top half and Row 2 to bottom half in PDF points', () => {
    const grid = computeCellGrid({ top: 10, bottom: 20, left: 15, right: 22 });
    expect(grid.sheetWidthMm).toBe(A4_LANDSCAPE_WIDTH_MM);
    expect(grid.sheetHeightMm).toBe(A4_LANDSCAPE_HEIGHT_MM);
    expect(grid.sheetWidthPt).toBeCloseTo(A4_LANDSCAPE_WIDTH_PT, 6);
    expect(grid.sheetHeightPt).toBeCloseTo(A4_LANDSCAPE_HEIGHT_PT, 6);

    // Row 1 Col 1 (index 0)
    const r1c1 = grid.cells[0];
    expect(r1c1.mm.x).toBeCloseTo(15, 6);
    expect(r1c1.mm.yFromTop).toBeCloseTo(10, 6);
    expect(r1c1.pt.x).toBeCloseTo(mmToPt(15), 6);
    expect(r1c1.pt.yFromBottom).toBeCloseTo(mmToPt(20 + 90), 6);

    // Row 2 Col 4 (index 7)
    const r2c4 = grid.cells[7];
    expect(r2c4.mm.x).toBeCloseTo(15 + 3 * 65, 6);
    expect(r2c4.mm.yFromTop).toBeCloseTo(10 + 90, 6);
    expect(r2c4.pt.x).toBeCloseTo(mmToPt(15 + 3 * 65), 6);
    expect(r2c4.pt.yFromBottom).toBeCloseTo(mmToPt(20), 6);
  });
});

describe('Proportional page placement and rotation transforms', () => {
  it('centers portrait and landscape pages proportionally without stretching', () => {
    const cellW = 100;
    const cellH = 200;

    // Wide landscape page inside tall cell
    const land = computePlacedPageBox(400, 200, cellW, cellH, 10, 20);
    expect(land.width).toBeCloseTo(100, 6);
    expect(land.height).toBeCloseTo(50, 6);
    expect(land.x).toBeCloseTo(10, 6);
    expect(land.y).toBeCloseTo(20 + 75, 6);

    // Very tall portrait page inside cell
    const port = computePlacedPageBox(100, 400, cellW, cellH, 10, 20);
    expect(port.width).toBeCloseTo(50, 6);
    expect(port.height).toBeCloseTo(200, 6);
    expect(port.x).toBeCloseTo(10 + 25, 6);
    expect(port.y).toBeCloseTo(20, 6);
  });

  it('adjusts PDF drawPage origin cleanly for 90, 180, and 270 degree rotations', () => {
    const cellPt = { x: 20, yFromBottom: 40, width: 100, height: 200 };

    // Unrotated 200x400 with /Rotate 90 becomes visual 400x200
    const r90 = computePdfDrawTransform(200, 400, 90, cellPt);
    expect(r90.rotateDegrees).toBe(-90);
    expect(r90.xScale).toBeCloseTo(r90.yScale, 6);
    expect(r90.placedBoxPt.width).toBeCloseTo(100, 6);
    expect(r90.placedBoxPt.height).toBeCloseTo(50, 6);
    expect(r90.x).toBeCloseTo(r90.placedBoxPt.x, 6);
    expect(r90.y).toBeCloseTo(r90.placedBoxPt.y + r90.placedBoxPt.height, 6);

    const r180 = computePdfDrawTransform(200, 400, 180, cellPt);
    expect(r180.rotateDegrees).toBe(180);
    expect(r180.x).toBeCloseTo(r180.placedBoxPt.x + r180.placedBoxPt.width, 6);
    expect(r180.y).toBeCloseTo(r180.placedBoxPt.y + r180.placedBoxPt.height, 6);

    const r270 = computePdfDrawTransform(200, 400, 270, cellPt);
    expect(r270.rotateDegrees).toBe(90);
    expect(r270.x).toBeCloseTo(r270.placedBoxPt.x + r270.placedBoxPt.width, 6);
    expect(r270.y).toBeCloseTo(r270.placedBoxPt.y, 6);
  });
});

describe('Export filename formatting', () => {
  it('generates combined, fronts, and backs filenames matching PRD spec', () => {
    expect(formatExportFilenames('Mathematics.pdf')).toEqual({
      combined: 'Mathematics_8UP_Imposed.pdf',
      fronts: 'Mathematics_8UP_Fronts.pdf',
      backs: 'Mathematics_8UP_Backs.pdf',
    });

    expect(formatExportFilenames('C:\\docs\\Exam Paper.PDF')).toEqual({
      combined: 'Exam Paper_8UP_Imposed.pdf',
      fronts: 'Exam Paper_8UP_Fronts.pdf',
      backs: 'Exam Paper_8UP_Backs.pdf',
    });

    expect(formatExportFilenames('Notes.pdf', { columns: 2, rows: 2 })).toEqual({
      combined: 'Notes_4UP_Imposed.pdf',
      fronts: 'Notes_4UP_Fronts.pdf',
      backs: 'Notes_4UP_Backs.pdf',
    });

    expect(formatExportFilenames('Notes.pdf', { columns: 4, rows: 4 })).toEqual({
      combined: 'Notes_16UP_Imposed.pdf',
      fronts: 'Notes_16UP_Fronts.pdf',
      backs: 'Notes_16UP_Backs.pdf',
    });
  });
});

describe('Generalized N-UP grids (2x2, 2x3, 4x4, custom) and Portrait orientation', () => {
  it('computes 2x2 (4-UP) long-edge duplex arrangement on Landscape and Portrait', () => {
    const land = buildImpositionPlan(10, { columns: 2, rows: 2 }, 'landscape');
    expect(land).toHaveLength(2); // ceil(10 / 8)
    // Sheet 1 Front: [1, 3] / [5, 7]; Back (top-bottom flip): [6, 8] / [2, 4]
    expect(land[0].front.map((c) => c.pageNumber)).toEqual([1, 3, 5, 7]);
    expect(land[0].back.map((c) => c.pageNumber)).toEqual([6, 8, 2, 4]);
    // Sheet 2: pages 9, 10
    expect(land[1].front.map((c) => c.pageNumber)).toEqual([9, null, null, null]);
    expect(land[1].back.map((c) => c.pageNumber)).toEqual([null, null, 10, null]);

    const port = buildImpositionPlan(8, { columns: 2, rows: 2 }, 'portrait');
    expect(port).toHaveLength(1);
    // Sheet 1 Front: [1, 3] / [5, 7]; Portrait Back (left-right flip): [4, 2] / [8, 6]
    expect(port[0].front.map((c) => c.pageNumber)).toEqual([1, 3, 5, 7]);
    expect(port[0].back.map((c) => c.pageNumber)).toEqual([4, 2, 8, 6]);
  });

  it('computes 2x3 (6-UP) and 4x4 (16-UP) and custom 5x3 (15-UP) layouts with exact back alignment', () => {
    const g2x3 = buildImpositionPlan(12, { columns: 2, rows: 3 }, 'landscape');
    expect(g2x3).toHaveLength(1);
    expect(g2x3[0].front.map((c) => c.pageNumber)).toEqual([1, 3, 5, 7, 9, 11]);
    expect(g2x3[0].back.map((c) => c.pageNumber)).toEqual([10, 12, 6, 8, 2, 4]);

    const g4x4 = buildImpositionPlan(32, { columns: 4, rows: 4 }, 'landscape');
    expect(g4x4).toHaveLength(1);
    expect(g4x4[0].front.map((c) => c.pageNumber)).toEqual([
      1, 3, 5, 7,
      9, 11, 13, 15,
      17, 19, 21, 23,
      25, 27, 29, 31,
    ]);
    expect(g4x4[0].back.map((c) => c.pageNumber)).toEqual([
      26, 28, 30, 32,
      18, 20, 22, 24,
      10, 12, 14, 16,
      2, 4, 6, 8,
    ]);

    // Verify back-to-back alignment invariant for arbitrary custom grid (5 cols x 3 rows)
    const customCols = 5;
    const customRows = 3;
    const customPlan = buildImpositionPlan(30, { columns: customCols, rows: customRows }, 'landscape');
    expect(customPlan).toHaveLength(1);
    for (let r = 0; r < customRows; r++) {
      for (let c = 0; c < customCols; c++) {
        const frontCell = customPlan[0].front[r * customCols + c];
        const backCell = customPlan[0].back[(customRows - 1 - r) * customCols + c];
        expect(backCell.pageNumber).toBe(frontCell.pageNumber! + 1);
      }
    }
  });

  it('adapts A4 margin validation and cell geometry to Portrait orientation', () => {
    const portVal = validateMargins(
      { top: 10, bottom: 10, left: 5, right: 5 },
      { columns: 2, rows: 3 },
      'portrait'
    );
    expect(portVal.valid).toBe(true);
    expect(portVal.sheetWidthMm).toBe(210);
    expect(portVal.sheetHeightMm).toBe(297);
    expect(portVal.usableWidthMm).toBe(200);
    expect(portVal.usableHeightMm).toBe(277);
    expect(portVal.cellWidthMm).toBe(100);
    expect(portVal.cellHeightMm).toBeCloseTo(277 / 3, 5);

    expect(
      validateMargins({ top: 150, bottom: 150, left: 5, right: 5 }, { columns: 2, rows: 2 }, 'portrait').valid
    ).toBe(false);
    expect(
      validateMargins({ top: 5, bottom: 5, left: 105, right: 105 }, { columns: 2, rows: 2 }, 'portrait').valid
    ).toBe(false);
  });
});
