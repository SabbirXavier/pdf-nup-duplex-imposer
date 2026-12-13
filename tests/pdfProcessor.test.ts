import { describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  A4_LANDSCAPE_HEIGHT_PT,
  A4_LANDSCAPE_WIDTH_PT,
  DEFAULT_MARGINS_MM,
  MarginConfig,
  buildBookletPlan,
  buildImpositionPlan,
  computeBookletGrid,
  computeCellGrid,
} from '../src/core/imposition';
import {
  PdfProcessingError,
  exportImposedPdf,
  inspectSourcePdf,
} from '../src/core/pdfProcessor';

interface ExtractedPageMarker {
  pageNumber: number;
  x: number;
  y: number;
}

async function createNumberedPdf(
  pageCount: number,
  options: {
    pageSizes?: Array<{ width: number; height: number; rotate?: number; blank?: boolean }>;
  } = {}
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);

  for (let i = 0; i < pageCount; i++) {
    const spec = options.pageSizes?.[i] ?? { width: 595.28, height: 841.89, rotate: 0 };
    const page = doc.addPage([spec.width, spec.height]);
    if (spec.rotate) {
      page.setRotation(degrees(spec.rotate));
    }
    if (!spec.blank) {
      page.drawText(`P${i + 1}`, {
        x: spec.width / 2 - 12,
        y: spec.height / 2 - 6,
        size: 18,
        font,
        color: rgb(0, 0, 0),
      });
    }
  }

  return doc.save();
}

async function extractMarkersPerOutputPage(
  pdfBytes: Uint8Array
): Promise<{
  pageSizes: Array<{ width: number; height: number }>;
  markersByPage: ExtractedPageMarker[][];
}> {
  const outDoc = await PDFDocument.load(pdfBytes);
  const pageSizes = outDoc.getPages().map((p) => p.getSize());

  const loadingTask = pdfjsLib.getDocument({
    data: pdfBytes.slice(),
    verbosity: 0,
  });
  const pdfJsDoc = await loadingTask.promise;

  const markersByPage: ExtractedPageMarker[][] = [];
  for (let pageIdx = 1; pageIdx <= pdfJsDoc.numPages; pageIdx++) {
    const page = await pdfJsDoc.getPage(pageIdx);
    const textContent = await page.getTextContent();
    const pageMarkers: ExtractedPageMarker[] = [];

    for (const item of textContent.items) {
      if ('str' in item && 'transform' in item) {
        const match = /^P(\d+)$/.exec(item.str.trim());
        if (match) {
          pageMarkers.push({
            pageNumber: Number(match[1]),
            x: item.transform[4],
            y: item.transform[5],
          });
        }
      }
    }
    markersByPage.push(pageMarkers);
  }

  await pdfJsDoc.cleanup();
  await loadingTask.destroy();

  return { pageSizes, markersByPage };
}

function mapMarkersToGridSlots(
  markers: ExtractedPageMarker[],
  margins: MarginConfig
): (number | null)[] {
  const grid = computeCellGrid(margins);
  const slots: (number | null)[] = Array(8).fill(null);

  for (const marker of markers) {
    const cell = grid.cells.find(
      (c) =>
        marker.x >= c.pt.x - 1 &&
        marker.x <= c.pt.x + c.pt.width + 1 &&
        marker.y >= c.pt.yFromBottom - 1 &&
        marker.y <= c.pt.yFromBottom + c.pt.height + 1
    );
    expect(cell).toBeDefined();
    if (cell) {
      expect(slots[cell.index]).toBeNull();
      slots[cell.index] = marker.pageNumber;
    }
  }

  return slots;
}

describe('PDF inspection and error handling', () => {
  it('rejects empty, non-PDF, corrupted, and zero-page PDFs', async () => {
    await expect(inspectSourcePdf(new Uint8Array(0), 'empty.pdf')).rejects.toMatchObject({
      code: 'INVALID_PDF',
    });

    const textBytes = new TextEncoder().encode('Not a PDF file at all');
    await expect(inspectSourcePdf(textBytes, 'fake.pdf')).rejects.toMatchObject({
      code: 'INVALID_PDF',
    });

    const corruptBytes = new TextEncoder().encode('%PDF-1.7\ncorrupted bytes %%EOF');
    await expect(inspectSourcePdf(corruptBytes, 'broken.pdf')).rejects.toMatchObject({
      code: 'CORRUPTED',
    });

    const zeroDoc = await PDFDocument.create();
    const zeroBytes = await zeroDoc.save({ addDefaultPage: false });
    await expect(inspectSourcePdf(zeroBytes, 'zero.pdf')).rejects.toMatchObject({
      code: 'ZERO_PAGES',
    });
  });

  it('detects encrypted PDFs cleanly without crashing', async () => {
    // Minimal valid PDF header with an /Encrypt dictionary entry in trailer
    const encryptedStub = new TextEncoder().encode(
      '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n' +
        '2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n' +
        '3 0 obj\n<< /Filter /Standard /V 2 /R 3 /O (abc) /U (def) /P -4 >>\nendobj\n' +
        'trailer\n<< /Root 1 0 R /Encrypt 3 0 R >>\n%%EOF'
    );

    let caught: unknown;
    try {
      await inspectSourcePdf(encryptedStub, 'locked.pdf');
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(PdfProcessingError);
    expect((caught as PdfProcessingError).code).toBe('ENCRYPTED');
  });
});

describe('PRD Acceptance Criteria: End-to-End PDF Imposition', () => {
  it('Test 1: 16-page PDF produces 1 physical sheet (2 imposed pages) in exact order', async () => {
    const srcBytes = await createNumberedPdf(16);
    const inspection = await inspectSourcePdf(srcBytes, 'test16.pdf');
    const plan = buildImpositionPlan(inspection.pageCount);

    const outBytes = await exportImposedPdf({
      sourceBytes: srcBytes,
      fileName: 'test16.pdf',
      pageSpecs: inspection.pageSpecs,
      plan,
      margins: DEFAULT_MARGINS_MM,
      mode: 'combined',
    });

    const { pageSizes, markersByPage } = await extractMarkersPerOutputPage(outBytes);
    expect(pageSizes).toHaveLength(2);
    for (const sz of pageSizes) {
      expect(sz.width).toBeCloseTo(A4_LANDSCAPE_WIDTH_PT, 1);
      expect(sz.height).toBeCloseTo(A4_LANDSCAPE_HEIGHT_PT, 1);
    }

    expect(mapMarkersToGridSlots(markersByPage[0], DEFAULT_MARGINS_MM)).toEqual([
      1, 3, 5, 7,
      9, 11, 13, 15,
    ]);
    expect(mapMarkersToGridSlots(markersByPage[1], DEFAULT_MARGINS_MM)).toEqual([
      10, 12, 14, 16,
      2, 4, 6, 8,
    ]);
  });

  it('Test 2: 24-page PDF produces 2 sheets (4 imposed pages) with unused cells left white', async () => {
    const srcBytes = await createNumberedPdf(24);
    const inspection = await inspectSourcePdf(srcBytes, 'test24.pdf');
    const plan = buildImpositionPlan(inspection.pageCount);

    const outBytes = await exportImposedPdf({
      sourceBytes: srcBytes,
      fileName: 'test24.pdf',
      pageSpecs: inspection.pageSpecs,
      plan,
      margins: DEFAULT_MARGINS_MM,
      mode: 'combined',
      combinedOrder: 'grouped',
    });

    const { markersByPage } = await extractMarkersPerOutputPage(outBytes);
    expect(markersByPage).toHaveLength(4);

    // Output order: Front 1, Front 2, Back 1, Back 2
    expect(mapMarkersToGridSlots(markersByPage[0], DEFAULT_MARGINS_MM)).toEqual([
      1, 3, 5, 7, 9, 11, 13, 15,
    ]);
    expect(mapMarkersToGridSlots(markersByPage[1], DEFAULT_MARGINS_MM)).toEqual([
      17, 19, 21, 23, null, null, null, null,
    ]);
    expect(mapMarkersToGridSlots(markersByPage[2], DEFAULT_MARGINS_MM)).toEqual([
      10, 12, 14, 16, 2, 4, 6, 8,
    ]);
    expect(mapMarkersToGridSlots(markersByPage[3], DEFAULT_MARGINS_MM)).toEqual([
      null, null, null, null, 18, 20, 22, 24,
    ]);
  });

  it('Test 3: 32-page PDF places all 32 pages exactly once across 2 full sheets', async () => {
    const srcBytes = await createNumberedPdf(32);
    const inspection = await inspectSourcePdf(srcBytes, 'test32.pdf');
    const plan = buildImpositionPlan(inspection.pageCount);

    const outBytes = await exportImposedPdf({
      sourceBytes: srcBytes,
      fileName: 'test32.pdf',
      pageSpecs: inspection.pageSpecs,
      plan,
      margins: DEFAULT_MARGINS_MM,
      mode: 'combined',
    });

    const { markersByPage } = await extractMarkersPerOutputPage(outBytes);
    expect(markersByPage).toHaveLength(4);

    const allPlaced = markersByPage.flatMap((m) =>
      mapMarkersToGridSlots(m, DEFAULT_MARGINS_MM)
    );
    expect(allPlaced.filter((n) => n === null)).toHaveLength(0);
    expect([...(allPlaced as number[])].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 32 }, (_, i) => i + 1)
    );
  });

  it('Test 4: 50-page PDF produces 4 physical sheets (8 imposed pages) with all 50 pages placed once', async () => {
    const srcBytes = await createNumberedPdf(50);
    const inspection = await inspectSourcePdf(srcBytes, 'test50.pdf');
    const plan = buildImpositionPlan(inspection.pageCount);

    const outBytes = await exportImposedPdf({
      sourceBytes: srcBytes,
      fileName: 'test50.pdf',
      pageSpecs: inspection.pageSpecs,
      plan,
      margins: DEFAULT_MARGINS_MM,
      mode: 'combined',
      combinedOrder: 'grouped',
    });

    const { markersByPage } = await extractMarkersPerOutputPage(outBytes);
    expect(markersByPage).toHaveLength(8);

    // Sheet 4 Front (index 3) and Sheet 4 Back (index 7)
    expect(mapMarkersToGridSlots(markersByPage[3], DEFAULT_MARGINS_MM)).toEqual([
      49, null, null, null, null, null, null, null,
    ]);
    expect(mapMarkersToGridSlots(markersByPage[7], DEFAULT_MARGINS_MM)).toEqual([
      null, null, null, null, 50, null, null, null,
    ]);

    const allPlaced = markersByPage
      .flatMap((m) => mapMarkersToGridSlots(m, DEFAULT_MARGINS_MM))
      .filter((n): n is number => n !== null);
    expect(allPlaced.sort((a, b) => a - b)).toEqual(
      Array.from({ length: 50 }, (_, i) => i + 1)
    );
  });

  it('Test 5: Custom asymmetric margins shift rendered page bounds inside the exported PDF', async () => {
    const customMargins: MarginConfig = { top: 24, bottom: 12, left: 32, right: 18 };
    const srcBytes = await createNumberedPdf(16);
    const inspection = await inspectSourcePdf(srcBytes, 'margins.pdf');
    const plan = buildImpositionPlan(inspection.pageCount);

    const outBytes = await exportImposedPdf({
      sourceBytes: srcBytes,
      fileName: 'margins.pdf',
      pageSpecs: inspection.pageSpecs,
      plan,
      margins: customMargins,
      mode: 'combined',
    });

    const { markersByPage } = await extractMarkersPerOutputPage(outBytes);
    expect(mapMarkersToGridSlots(markersByPage[0], customMargins)).toEqual([
      1, 3, 5, 7, 9, 11, 13, 15,
    ]);
    expect(mapMarkersToGridSlots(markersByPage[1], customMargins)).toEqual([
      10, 12, 14, 16, 2, 4, 6, 8,
    ]);
  });

  it('Test 6: Handles mixed portrait, landscape, rotated (90/180/270), custom CropBox, and blank pages', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.HelveticaBold);

    const specs = [
      { width: 595.28, height: 841.89, rotate: 0 }, // 1: A4 Portrait
      { width: 841.89, height: 595.28, rotate: 0 }, // 2: A4 Landscape
      { width: 595.28, height: 841.89, rotate: 90 }, // 3: Rotated Landscape
      { width: 500, height: 500, rotate: 180 }, // 4: Square 180°
      { width: 612, height: 792, rotate: 270, cropBox: { x: 100, y: 100, width: 400, height: 500 } }, // 5: Cropped & rotated 270°
      { width: 595.28, height: 841.89, blank: true }, // 6: Blank content-less page
    ];

    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const page = doc.addPage([s.width, s.height]);
      if (s.rotate) page.setRotation(degrees(s.rotate));
      if (s.cropBox) {
        page.setCropBox(s.cropBox.x, s.cropBox.y, s.cropBox.width, s.cropBox.height);
      }
      if (!s.blank) {
        const targetX = s.cropBox ? s.cropBox.x + s.cropBox.width / 2 - 10 : s.width / 2 - 10;
        const targetY = s.cropBox ? s.cropBox.y + s.cropBox.height / 2 - 6 : s.height / 2 - 6;
        page.drawText(`P${i + 1}`, {
          x: targetX,
          y: targetY,
          size: 16,
          font,
          color: rgb(0, 0, 0),
        });
      }
    }

    const srcBytes = await doc.save();

    const inspection = await inspectSourcePdf(srcBytes, 'mixed.pdf');
    expect(inspection.hasMixedDimensions).toBe(true);
    expect(inspection.hasPortraitAndLandscape).toBe(true);
    expect(inspection.hasBlankPages).toBe(true);
    // Page 5 has CropBox 400x500 rotated 270 -> visual 500x400
    expect(inspection.pageSpecs[4].visualWidthPt).toBeCloseTo(500, 1);
    expect(inspection.pageSpecs[4].visualHeightPt).toBeCloseTo(400, 1);

    const plan = buildImpositionPlan(inspection.pageCount);
    const outBytes = await exportImposedPdf({
      sourceBytes: srcBytes,
      fileName: 'mixed.pdf',
      pageSpecs: inspection.pageSpecs,
      plan,
      margins: DEFAULT_MARGINS_MM,
      mode: 'combined',
    });

    const { markersByPage } = await extractMarkersPerOutputPage(outBytes);
    // Page 6 is blank, so only 1..5 have text markers
    expect(mapMarkersToGridSlots(markersByPage[0], DEFAULT_MARGINS_MM)).toEqual([
      1, 3, 5, null, null, null, null, null,
    ]);
    expect(mapMarkersToGridSlots(markersByPage[1], DEFAULT_MARGINS_MM)).toEqual([
      null, null, null, null, 2, 4, null, null,
    ]);
  });

  it('Test 7: Combined export puts all fronts before all backs; separate exports match fronts/backs', async () => {
    const srcBytes = await createNumberedPdf(40); // 3 sheets
    const inspection = await inspectSourcePdf(srcBytes, 'order.pdf');
    const plan = buildImpositionPlan(inspection.pageCount);

    const frontsBytes = await exportImposedPdf({
      sourceBytes: srcBytes,
      fileName: 'order.pdf',
      pageSpecs: inspection.pageSpecs,
      plan,
      margins: DEFAULT_MARGINS_MM,
      mode: 'fronts',
    });
    const backsBytes = await exportImposedPdf({
      sourceBytes: srcBytes,
      fileName: 'order.pdf',
      pageSpecs: inspection.pageSpecs,
      plan,
      margins: DEFAULT_MARGINS_MM,
      mode: 'backs',
    });
    const combinedBytes = await exportImposedPdf({
      sourceBytes: srcBytes,
      fileName: 'order.pdf',
      pageSpecs: inspection.pageSpecs,
      plan,
      margins: DEFAULT_MARGINS_MM,
      mode: 'combined',
      combinedOrder: 'grouped',
    });

    const fronts = await extractMarkersPerOutputPage(frontsBytes);
    const backs = await extractMarkersPerOutputPage(backsBytes);
    const combined = await extractMarkersPerOutputPage(combinedBytes);

    expect(fronts.markersByPage).toHaveLength(3);
    expect(backs.markersByPage).toHaveLength(3);
    expect(combined.markersByPage).toHaveLength(6);

    // Combined pages 0..2 match Fronts sheets 1..3
    for (let s = 0; s < 3; s++) {
      expect(mapMarkersToGridSlots(combined.markersByPage[s], DEFAULT_MARGINS_MM)).toEqual(
        mapMarkersToGridSlots(fronts.markersByPage[s], DEFAULT_MARGINS_MM)
      );
      expect(mapMarkersToGridSlots(combined.markersByPage[s + 3], DEFAULT_MARGINS_MM)).toEqual(
        mapMarkersToGridSlots(backs.markersByPage[s], DEFAULT_MARGINS_MM)
      );
    }

    // Spot check Sheet 3 Front and Back
    expect(mapMarkersToGridSlots(combined.markersByPage[2], DEFAULT_MARGINS_MM)).toEqual([
      33, 35, 37, 39, null, null, null, null,
    ]);
    expect(mapMarkersToGridSlots(combined.markersByPage[5], DEFAULT_MARGINS_MM)).toEqual([
      null, null, null, null, 34, 36, 38, 40,
    ]);
  });

  it('Default interleaved combined order produces Front 1, Back 1, Front 2, Back 2 (and handles 25 & 32 pages cleanly)', async () => {
    // 32-page PDF -> 2 sheets (4 pages): F1, B1, F2, B2
    const src32 = await createNumberedPdf(32);
    const insp32 = await inspectSourcePdf(src32, 'doc32.pdf');
    const out32 = await exportImposedPdf({
      sourceBytes: src32,
      fileName: 'doc32.pdf',
      pageSpecs: insp32.pageSpecs,
      plan: buildImpositionPlan(32),
      margins: DEFAULT_MARGINS_MM,
      mode: 'combined',
    });

    const parsed32 = await extractMarkersPerOutputPage(out32);
    expect(parsed32.markersByPage).toHaveLength(4);
    expect(mapMarkersToGridSlots(parsed32.markersByPage[0], DEFAULT_MARGINS_MM)).toEqual([
      1, 3, 5, 7, 9, 11, 13, 15,
    ]);
    expect(mapMarkersToGridSlots(parsed32.markersByPage[1], DEFAULT_MARGINS_MM)).toEqual([
      10, 12, 14, 16, 2, 4, 6, 8,
    ]);
    expect(mapMarkersToGridSlots(parsed32.markersByPage[2], DEFAULT_MARGINS_MM)).toEqual([
      17, 19, 21, 23, 25, 27, 29, 31,
    ]);
    expect(mapMarkersToGridSlots(parsed32.markersByPage[3], DEFAULT_MARGINS_MM)).toEqual([
      26, 28, 30, 32, 18, 20, 22, 24,
    ]);

    // 25-page PDF -> page 25 appears once in Sheet 2 Front (page 3), remaining slots stay white
    const src25 = await createNumberedPdf(25);
    const insp25 = await inspectSourcePdf(src25, 'doc25.pdf');
    const out25 = await exportImposedPdf({
      sourceBytes: src25,
      fileName: 'doc25.pdf',
      pageSpecs: insp25.pageSpecs,
      plan: buildImpositionPlan(25),
      margins: DEFAULT_MARGINS_MM,
      mode: 'combined',
    });

    const parsed25 = await extractMarkersPerOutputPage(out25);
    expect(parsed25.markersByPage).toHaveLength(4);
    expect(mapMarkersToGridSlots(parsed25.markersByPage[1], DEFAULT_MARGINS_MM)).toEqual([
      10, 12, 14, 16, 2, 4, 6, 8,
    ]);
    expect(mapMarkersToGridSlots(parsed25.markersByPage[2], DEFAULT_MARGINS_MM)).toEqual([
      17, 19, 21, 23, 25, null, null, null,
    ]);
    expect(mapMarkersToGridSlots(parsed25.markersByPage[3], DEFAULT_MARGINS_MM)).toEqual([
      null, null, null, null, 18, 20, 22, 24,
    ]);
  });

  it('preserves visual corner orientation identically to PDF.js across 0, 90, 180, 270 rotations', async () => {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    const rotations = [0, 90, 180, 270] as const;

    // Place marker near unrotated (x=60, y=520) on a 400x600 page for pages 1, 2, 3, 4.
    // Using pages 1, 3 (Front R1C1, R1C2) and 2, 4 (Back R2C1, R2C2)
    for (let i = 0; i < rotations.length; i++) {
      const page = doc.addPage([400, 600]);
      page.setRotation(degrees(rotations[i]));
      page.drawText(`M${i + 1}`, {
        x: 60,
        y: 520,
        size: 14,
        font,
        color: rgb(0, 0, 0),
      });
    }

    const srcBytes = await doc.save();

    // Measure normalized visual position (0..1 left-to-right, 0..1 bottom-to-top) in original PDF via PDF.js
    const srcLoading = pdfjsLib.getDocument({ data: srcBytes.slice(), verbosity: 0 });
    const srcJsDoc = await srcLoading.promise;
    const expectedNorm: Record<number, { nx: number; ny: number }> = {};

    for (let p = 1; p <= 4; p++) {
      const page = await srcJsDoc.getPage(p);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      const item = tc.items.find((it) => 'str' in it && it.str.includes(`M${p}`)) as
        | { transform: number[] }
        | undefined;
      expect(item).toBeDefined();
      const [vx, vy] = vp.convertToViewportPoint(item!.transform[4], item!.transform[5]);
      // Convert viewport top-down y to bottom-up normalized [0..1]
      expectedNorm[p] = {
        nx: vx / vp.width,
        ny: 1 - vy / vp.height,
      };
    }
    await srcJsDoc.cleanup();
    await srcLoading.destroy();

    // Impose and measure normalized position within each cell
    const inspection = await inspectSourcePdf(srcBytes, 'rotations.pdf');
    const plan = buildImpositionPlan(4);
    const outBytes = await exportImposedPdf({
      sourceBytes: srcBytes,
      fileName: 'rotations.pdf',
      pageSpecs: inspection.pageSpecs,
      plan,
      margins: DEFAULT_MARGINS_MM,
      mode: 'combined',
    });

    const outLoading = pdfjsLib.getDocument({ data: outBytes.slice(), verbosity: 0 });
    const outJsDoc = await outLoading.promise;
    const grid = computeCellGrid(DEFAULT_MARGINS_MM);

    // Output page 1 (Front): M1 at cell 0 (R1C1), M3 at cell 1 (R1C2)
    // Output page 2 (Back):  M2 at cell 4 (R2C1), M4 at cell 5 (R2C2)
    const checks: Array<{ outPage: number; marker: number; cellIdx: number }> = [
      { outPage: 1, marker: 1, cellIdx: 0 },
      { outPage: 1, marker: 3, cellIdx: 1 },
      { outPage: 2, marker: 2, cellIdx: 4 },
      { outPage: 2, marker: 4, cellIdx: 5 },
    ];

    for (const c of checks) {
      const outPage = await outJsDoc.getPage(c.outPage);
      const tc = await outPage.getTextContent();
      const item = tc.items.find((it) => 'str' in it && it.str.includes(`M${c.marker}`)) as
        | { transform: number[] }
        | undefined;
      expect(item).toBeDefined();
      const cell = grid.cells[c.cellIdx].pt;
      const spec = inspection.pageSpecs[c.marker - 1];
      const scale = Math.min(cell.width / spec.visualWidthPt, cell.height / spec.visualHeightPt);
      const drawW = spec.visualWidthPt * scale;
      const drawH = spec.visualHeightPt * scale;
      const boxX = cell.x + (cell.width - drawW) / 2;
      const boxY = cell.yFromBottom + (cell.height - drawH) / 2;

      const actualNx = (item!.transform[4] - boxX) / drawW;
      const actualNy = (item!.transform[5] - boxY) / drawH;

      expect(actualNx).toBeCloseTo(expectedNorm[c.marker].nx, 2);
      expect(actualNy).toBeCloseTo(expectedNorm[c.marker].ny, 2);
    }

    await outJsDoc.cleanup();
    await outLoading.destroy();
  });

  it('exports 2x2 (4-UP), 2x3 Portrait (6-UP), and 4x4 (16-UP) imposed PDFs accurately', async () => {
    // 1) 4-UP (2x2) Landscape on 10 pages -> 2 sheets (4 output pages)
    const src10 = await createNumberedPdf(10);
    const insp10 = await inspectSourcePdf(src10, 'g2x2.pdf');
    const grid2x2 = { columns: 2, rows: 2 };
    const out2x2 = await exportImposedPdf({
      sourceBytes: src10,
      fileName: 'g2x2.pdf',
      pageSpecs: insp10.pageSpecs,
      plan: buildImpositionPlan(10, grid2x2, 'landscape'),
      margins: DEFAULT_MARGINS_MM,
      grid: grid2x2,
      orientation: 'landscape',
      mode: 'combined',
      combinedOrder: 'interleaved',
    });
    const parsed2x2 = await extractMarkersPerOutputPage(out2x2);
    expect(parsed2x2.markersByPage).toHaveLength(4);
    const geom2x2 = computeCellGrid(DEFAULT_MARGINS_MM, grid2x2, 'landscape');
    const checkGrid = (markers: ExtractedPageMarker[], cellsGeom: typeof geom2x2.cells) => {
      const slots: (number | null)[] = Array(cellsGeom.length).fill(null);
      for (const m of markers) {
        const cell = cellsGeom.find(
          (c) =>
            m.x >= c.pt.x - 1 &&
            m.x <= c.pt.x + c.pt.width + 1 &&
            m.y >= c.pt.yFromBottom - 1 &&
            m.y <= c.pt.yFromBottom + c.pt.height + 1
        );
        expect(cell).toBeDefined();
        slots[cell!.index] = m.pageNumber;
      }
      return slots;
    };
    expect(checkGrid(parsed2x2.markersByPage[0], geom2x2.cells)).toEqual([1, 3, 5, 7]);
    expect(checkGrid(parsed2x2.markersByPage[1], geom2x2.cells)).toEqual([6, 8, 2, 4]);
    expect(checkGrid(parsed2x2.markersByPage[2], geom2x2.cells)).toEqual([9, null, null, null]);
    expect(checkGrid(parsed2x2.markersByPage[3], geom2x2.cells)).toEqual([null, null, 10, null]);

    // 2) 6-UP (2x3) Portrait on 12 pages -> 1 sheet (2 output pages, A4 Portrait dimensions)
    const src12 = await createNumberedPdf(12);
    const insp12 = await inspectSourcePdf(src12, 'g2x3p.pdf');
    const grid2x3 = { columns: 2, rows: 3 };
    const out2x3p = await exportImposedPdf({
      sourceBytes: src12,
      fileName: 'g2x3p.pdf',
      pageSpecs: insp12.pageSpecs,
      plan: buildImpositionPlan(12, grid2x3, 'portrait'),
      margins: DEFAULT_MARGINS_MM,
      grid: grid2x3,
      orientation: 'portrait',
      mode: 'combined',
    });
    const parsed2x3p = await extractMarkersPerOutputPage(out2x3p);
    expect(parsed2x3p.pageSizes).toHaveLength(2);
    expect(parsed2x3p.pageSizes[0].width).toBeCloseTo(A4_LANDSCAPE_HEIGHT_PT, 1); // 210mm
    expect(parsed2x3p.pageSizes[0].height).toBeCloseTo(A4_LANDSCAPE_WIDTH_PT, 1); // 297mm
    const geom2x3p = computeCellGrid(DEFAULT_MARGINS_MM, grid2x3, 'portrait');
    expect(checkGrid(parsed2x3p.markersByPage[0], geom2x3p.cells)).toEqual([1, 3, 5, 7, 9, 11]);
    expect(checkGrid(parsed2x3p.markersByPage[1], geom2x3p.cells)).toEqual([4, 2, 8, 6, 12, 10]);

    // 3) 16-UP (4x4) Landscape on 32 pages -> 1 sheet (2 output pages)
    const src32 = await createNumberedPdf(32);
    const insp32 = await inspectSourcePdf(src32, 'g4x4.pdf');
    const grid4x4 = { columns: 4, rows: 4 };
    const out4x4 = await exportImposedPdf({
      sourceBytes: src32,
      fileName: 'g4x4.pdf',
      pageSpecs: insp32.pageSpecs,
      plan: buildImpositionPlan(32, grid4x4, 'landscape'),
      margins: DEFAULT_MARGINS_MM,
      grid: grid4x4,
      orientation: 'landscape',
      mode: 'combined',
    });
    const parsed4x4 = await extractMarkersPerOutputPage(out4x4);
    expect(parsed4x4.markersByPage).toHaveLength(2);
    const geom4x4 = computeCellGrid(DEFAULT_MARGINS_MM, grid4x4, 'landscape');
    expect(checkGrid(parsed4x4.markersByPage[0], geom4x4.cells)).toEqual([
      1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31,
    ]);
    expect(checkGrid(parsed4x4.markersByPage[1], geom4x4.cells)).toEqual([
      26, 28, 30, 32, 18, 20, 22, 24, 10, 12, 14, 16, 2, 4, 6, 8,
    ]);
  });

  it('exports 2-Up A5 booklet PDFs covering n=1, 4, 5, 6, short/long-edge duplex, and fold marks', async () => {
    // 1) n = 6, Short-Edge Duplex (0 deg back rotation), combined interleaved + fold marks
    const src6 = await createNumberedPdf(6);
    const insp6 = await inspectSourcePdf(src6, 'Booklet6.pdf');
    const outShort = await exportImposedPdf({
      sourceBytes: src6,
      fileName: 'Booklet6.pdf',
      pageSpecs: insp6.pageSpecs,
      plan: buildBookletPlan(6),
      margins: DEFAULT_MARGINS_MM,
      impositionKind: 'booklet',
      bookletOptions: { duplexMode: 'short-edge', drawFoldMarks: true },
      mode: 'combined',
      combinedOrder: 'interleaved',
    });

    const outDocShort = await PDFDocument.load(outShort);
    const shortPages = outDocShort.getPages();
    expect(shortPages).toHaveLength(4);
    for (const page of shortPages) {
      expect(page.getSize().width).toBeCloseTo(A4_LANDSCAPE_WIDTH_PT, 1);
      expect(page.getSize().height).toBeCloseTo(A4_LANDSCAPE_HEIGHT_PT, 1);
      expect(page.getRotation().angle).toBe(0);
    }

    const parsedShort = await extractMarkersPerOutputPage(outShort);
    const bookletGeom = computeBookletGrid();
    const mapBookletSlots = (markers: ExtractedPageMarker[]) => {
      const slots: (number | null)[] = [null, null];
      for (const m of markers) {
        const cell = bookletGeom.cells.find(
          (c) => m.x >= c.pt.x - 1 && m.x <= c.pt.x + c.pt.width + 1
        );
        expect(cell).toBeDefined();
        slots[cell!.index] = m.pageNumber;
      }
      return slots;
    };
    // p1 = [Blank, 1], p2 = [2, Blank], p3 = [6, 3], p4 = [4, 5]
    expect(mapBookletSlots(parsedShort.markersByPage[0])).toEqual([null, 1]);
    expect(mapBookletSlots(parsedShort.markersByPage[1])).toEqual([2, null]);
    expect(mapBookletSlots(parsedShort.markersByPage[2])).toEqual([6, 3]);
    expect(mapBookletSlots(parsedShort.markersByPage[3])).toEqual([4, 5]);

    // Verify center fold crease lines at x = 148.5 mm (420.94 pt) when drawFoldMarks=true
    const shortLoader = pdfjsLib.getDocument({ data: outShort.slice(), verbosity: 0 });
    const shortJsDoc = await shortLoader.promise;
    const p1Js = await shortJsDoc.getPage(1);
    const opsWithMarks = await p1Js.getOperatorList();
    const foldStrokeIndices = opsWithMarks.fnArray
      .map((fn, idx) =>
        fn === pdfjsLib.OPS.constructPath &&
        opsWithMarks.argsArray[idx]?.[0] === pdfjsLib.OPS.stroke
          ? idx
          : -1
      )
      .filter((idx) => idx >= 0);
    expect(foldStrokeIndices).toHaveLength(2);
    for (const idx of foldStrokeIndices) {
      const bounds = opsWithMarks.argsArray[idx][2] as Float32Array;
      expect(bounds[0]).toBeCloseTo(A4_LANDSCAPE_WIDTH_PT / 2, 1);
      expect(bounds[2]).toBeCloseTo(A4_LANDSCAPE_WIDTH_PT / 2, 1);
    }
    await shortJsDoc.cleanup();
    await shortLoader.destroy();

    // 2) n = 4, Long-Edge Duplex (180 deg back rotation), verify rotation & visual viewport coordinates
    const src4 = await createNumberedPdf(4);
    const insp4 = await inspectSourcePdf(src4, 'Booklet4.pdf');
    const outLong = await exportImposedPdf({
      sourceBytes: src4,
      fileName: 'Booklet4.pdf',
      pageSpecs: insp4.pageSpecs,
      plan: buildBookletPlan(4),
      margins: DEFAULT_MARGINS_MM,
      impositionKind: 'booklet',
      bookletOptions: { duplexMode: 'long-edge', drawFoldMarks: false },
      mode: 'combined',
      combinedOrder: 'interleaved',
    });

    const outDocLong = await PDFDocument.load(outLong);
    const longPages = outDocLong.getPages();
    expect(longPages).toHaveLength(2);
    expect(longPages[0].getRotation().angle).toBe(0);
    expect(longPages[1].getRotation().angle).toBe(180);

    // Visually on Page 2 (rotated 180 deg): marker P2 moves to the right half & P3 to the left half!
    const longLoader = pdfjsLib.getDocument({ data: outLong.slice(), verbosity: 0 });
    const longJsDoc = await longLoader.promise;
    const backJsPage = await longJsDoc.getPage(2);
    const viewport = backJsPage.getViewport({ scale: 1 });
    const backText = await backJsPage.getTextContent();
    const visualX = new Map<number, number>();
    for (const item of backText.items) {
      if ('str' in item && 'transform' in item) {
        const m = /^P(\d+)$/.exec(item.str.trim());
        if (m) {
          const [vx] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
          visualX.set(Number(m[1]), vx);
        }
      }
    }
    expect(visualX.get(3)!).toBeLessThan(viewport.width / 2);
    expect(visualX.get(2)!).toBeGreaterThan(viewport.width / 2);

    // Also verify drawFoldMarks=false produces no extra stroke ops on simple text pages
    const p1LongJs = await longJsDoc.getPage(1);
    const opsNoMarks = await p1LongJs.getOperatorList();
    const noFoldStrokes = opsNoMarks.fnArray.filter(
      (fn, idx) =>
        fn === pdfjsLib.OPS.constructPath &&
        opsNoMarks.argsArray[idx]?.[0] === pdfjsLib.OPS.stroke
    );
    expect(noFoldStrokes).toHaveLength(0);
    await longJsDoc.cleanup();
    await longLoader.destroy();

    // 3) n = 1, plus split Fronts / Backs & grouped manual batch order on n = 5
    const src1 = await createNumberedPdf(1);
    const insp1 = await inspectSourcePdf(src1, 'SinglePage.pdf');
    const out1 = await exportImposedPdf({
      sourceBytes: src1,
      fileName: 'SinglePage.pdf',
      pageSpecs: insp1.pageSpecs,
      plan: buildBookletPlan(1),
      margins: DEFAULT_MARGINS_MM,
      impositionKind: 'booklet',
      bookletOptions: { duplexMode: 'short-edge', drawFoldMarks: false },
      mode: 'combined',
    });
    const parsed1 = await extractMarkersPerOutputPage(out1);
    expect(mapBookletSlots(parsed1.markersByPage[0])).toEqual([null, 1]);
    expect(mapBookletSlots(parsed1.markersByPage[1])).toEqual([null, null]);

    const src5 = await createNumberedPdf(5, {
      pageSizes: [
        { width: 612, height: 792 }, // US Letter Portrait
        { width: 841.89, height: 595.28 }, // A4 Landscape
        { width: 595.28, height: 841.89, rotate: 90 }, // Pre-rotated 90 deg
        { width: 595.28, height: 841.89, blank: true }, // Content-less blank page
        { width: 595.28, height: 841.89 },
      ],
    });
    const insp5 = await inspectSourcePdf(src5, 'Mixed5.pdf');
    const outBacksGrouped = await exportImposedPdf({
      sourceBytes: src5,
      fileName: 'Mixed5.pdf',
      pageSpecs: insp5.pageSpecs,
      plan: buildBookletPlan(5),
      margins: DEFAULT_MARGINS_MM,
      impositionKind: 'booklet',
      bookletOptions: { duplexMode: 'long-edge', drawFoldMarks: true },
      mode: 'backs',
    });
    const outDocBacks = await PDFDocument.load(outBacksGrouped);
    expect(outDocBacks.getPageCount()).toBe(2);
    expect(outDocBacks.getPages().map((p) => p.getRotation().angle)).toEqual([180, 180]);
  });

  it('shifts rendered PDF cell positions symmetrically when columnGap and rowGap are set', async () => {
    const src8 = await createNumberedPdf(8);
    const insp8 = await inspectSourcePdf(src8, 'GapTest.pdf');
    const grid2x2 = { columns: 2, rows: 2 };
    const spacing = { columnGap: 12, rowGap: 16 };

    const outNoGap = await exportImposedPdf({
      sourceBytes: src8,
      fileName: 'GapTest.pdf',
      pageSpecs: insp8.pageSpecs,
      plan: buildImpositionPlan(8, grid2x2, 'landscape'),
      margins: DEFAULT_MARGINS_MM,
      grid: grid2x2,
      orientation: 'landscape',
      mode: 'combined',
    });

    const outWithGap = await exportImposedPdf({
      sourceBytes: src8,
      fileName: 'GapTest.pdf',
      pageSpecs: insp8.pageSpecs,
      plan: buildImpositionPlan(8, grid2x2, 'landscape'),
      margins: DEFAULT_MARGINS_MM,
      spacing,
      grid: grid2x2,
      orientation: 'landscape',
      mode: 'combined',
    });

    const parsedNoGap = await extractMarkersPerOutputPage(outNoGap);
    const parsedWithGap = await extractMarkersPerOutputPage(outWithGap);
    const geomWithGap = computeCellGrid(DEFAULT_MARGINS_MM, grid2x2, 'landscape', spacing);

    // Every Front marker falls cleanly inside its gap-adjusted cell box
    const findByPage = (markers: ExtractedPageMarker[], p: number) =>
      markers.find((m) => m.pageNumber === p)!;

    for (const [cellIdx, pageNum] of [
      [0, 1],
      [1, 3],
      [2, 5],
      [3, 7],
    ] as const) {
      const m = findByPage(parsedWithGap.markersByPage[0], pageNum);
      const box = geomWithGap.cells[cellIdx].pt;
      expect(m.x).toBeGreaterThanOrEqual(box.x - 1);
      expect(m.x).toBeLessThanOrEqual(box.x + box.width + 1);
      expect(m.y).toBeGreaterThanOrEqual(box.yFromBottom - 1);
      expect(m.y).toBeLessThanOrEqual(box.yFromBottom + box.height + 1);
    }

    // Center-to-center horizontal distance matches cellWidthPt + colGapPt
    const p1Gap = findByPage(parsedWithGap.markersByPage[0], 1);
    const p3Gap = findByPage(parsedWithGap.markersByPage[0], 3);
    const p5Gap = findByPage(parsedWithGap.markersByPage[0], 5);

    const p1NoGap = findByPage(parsedNoGap.markersByPage[0], 1);
    const p3NoGap = findByPage(parsedNoGap.markersByPage[0], 3);
    const p5NoGap = findByPage(parsedNoGap.markersByPage[0], 5);

    expect(p3Gap.x - p1Gap.x).toBeGreaterThan(p3NoGap.x - p1NoGap.x);
    expect(p1Gap.y - p5Gap.y).toBeGreaterThan(p1NoGap.y - p5NoGap.y);
  });
});
