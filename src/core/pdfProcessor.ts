import {
  EncryptedPDFError,
  MissingPageContentsEmbeddingError,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFEmbeddedPage,
  PDFName,
  PDFNumber,
  PDFPage,
  PDFStream,
  degrees,
  rgb,
} from 'pdf-lib';
import {
  BookletOptions,
  CellAssignment,
  CombinedOrder,
  DEFAULT_BOOKLET_OPTIONS,
  DEFAULT_GRID_CONFIG,
  DEFAULT_SPACING_MM,
  ExportMode,
  GridConfig,
  ImpositionKind,
  MarginConfig,
  PaperOrientation,
  PhysicalSheetPlan,
  QuadrantRotation,
  SpacingConfig,
  computeBookletGrid,
  computeCellGrid,
  computePdfDrawTransform,
  mmToPt,
  normalizeRotation,
  validateMargins,
} from './imposition';

export type PdfErrorCode =
  | 'NO_FILE'
  | 'INVALID_PDF'
  | 'CORRUPTED'
  | 'ENCRYPTED'
  | 'ZERO_PAGES'
  | 'OUT_OF_MEMORY'
  | 'EXPORT_FAILED'
  | 'CANCELLED';

export class PdfProcessingError extends Error {
  public readonly code: PdfErrorCode;

  constructor(code: PdfErrorCode, message: string, cause?: unknown) {
    super(message);
    this.name = 'PdfProcessingError';
    this.code = code;
    if (cause !== undefined) {
      (this as { cause?: unknown }).cause = cause;
    }
  }
}

export interface BoundingRectPt {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type PageOrientation = 'portrait' | 'landscape' | 'square';

export interface SourcePageSpec {
  pageNumber: number; // 1-based
  cropBoxPt: BoundingRectPt;
  rotationDeg: QuadrantRotation;
  visualWidthPt: number;
  visualHeightPt: number;
  orientation: PageOrientation;
  hasContents: boolean;
}

export interface SourcePdfInspection {
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  pageSpecs: SourcePageSpec[];
  hasMixedDimensions: boolean;
  hasPortraitAndLandscape: boolean;
  hasInteractiveFormsOrAnnotations: boolean;
  hasBlankPages: boolean;
  notices: string[];
}

export interface ExportProgress {
  completedSteps: number;
  totalSteps: number;
  percent: number;
  label: string;
}

const PDF_SIGNATURE = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"
const LARGE_FILE_WARNING_BYTES = 80 * 1024 * 1024;
const LARGE_PAGE_WARNING_COUNT = 300;

export function hasPdfHeader(bytes: Uint8Array): boolean {
  if (bytes.byteLength < PDF_SIGNATURE.length) {
    return false;
  }
  const searchLimit = Math.min(bytes.byteLength - PDF_SIGNATURE.length, 1024);
  for (let i = 0; i <= searchLimit; i++) {
    let match = true;
    for (let j = 0; j < PDF_SIGNATURE.length; j++) {
      if (bytes[i + j] !== PDF_SIGNATURE[j]) {
        match = false;
        break;
      }
    }
    if (match) {
      return true;
    }
  }
  return false;
}

function normalizeBox(rect: {
  x: number;
  y: number;
  width: number;
  height: number;
}): { minX: number; minY: number; maxX: number; maxY: number } {
  const x1 = rect.x;
  const x2 = rect.x + rect.width;
  const y1 = rect.y;
  const y2 = rect.y + rect.height;
  return {
    minX: Math.min(x1, x2),
    minY: Math.min(y1, y2),
    maxX: Math.max(x1, x2),
    maxY: Math.max(y1, y2),
  };
}

export function getEffectivePageBox(page: PDFPage): BoundingRectPt {
  const media = normalizeBox(page.getMediaBox());
  const rawCrop = page.node.CropBox()
    ? normalizeBox(page.getCropBox())
    : media;

  const minX = Math.max(media.minX, rawCrop.minX);
  const minY = Math.max(media.minY, rawCrop.minY);
  const maxX = Math.min(media.maxX, rawCrop.maxX);
  const maxY = Math.min(media.maxY, rawCrop.maxY);

  const width = maxX - minX;
  const height = maxY - minY;

  if (width > 0 && height > 0) {
    return { x: minX, y: minY, width, height };
  }

  const fallbackWidth = Math.max(1, media.maxX - media.minX);
  const fallbackHeight = Math.max(1, media.maxY - media.minY);
  return {
    x: media.minX,
    y: media.minY,
    width: fallbackWidth,
    height: fallbackHeight,
  };
}

function pageHasContents(page: PDFPage): boolean {
  const contents = page.node.Contents();
  if (!contents) {
    return false;
  }
  if (contents instanceof PDFStream) {
    return true;
  }
  if (contents instanceof PDFArray) {
    if (contents.size() === 0) {
      return false;
    }
    for (let i = 0; i < contents.size(); i++) {
      const entry = contents.lookup(i);
      if (entry instanceof PDFStream) {
        return true;
      }
    }
    return false;
  }
  return false;
}

function getOrientation(width: number, height: number): PageOrientation {
  const diff = Math.abs(width - height);
  if (diff < 0.5) {
    return 'square';
  }
  return width > height ? 'landscape' : 'portrait';
}

function isMemoryError(error: unknown): boolean {
  if (error instanceof RangeError) {
    return true;
  }
  if (error instanceof Error) {
    return /out of memory|memory|allocation|array buffer|invalid typed array/i.test(
      error.message
    );
  }
  return false;
}

function isEncryptedError(error: unknown): boolean {
  if (error instanceof EncryptedPDFError) {
    return true;
  }
  if (error instanceof Error) {
    return /encrypted|password/i.test(error.message);
  }
  return false;
}

export async function inspectSourcePdf(
  bytes: Uint8Array,
  fileName: string,
  fileSizeBytes = bytes.byteLength
): Promise<SourcePdfInspection> {
  if (!bytes || bytes.byteLength === 0) {
    throw new PdfProcessingError(
      'INVALID_PDF',
      'The selected file is empty (0 bytes). Choose a valid PDF document.'
    );
  }

  if (!hasPdfHeader(bytes)) {
    throw new PdfProcessingError(
      'INVALID_PDF',
      `"${fileName}" is not a valid PDF file (missing %PDF header).`
    );
  }

  let pdfDoc: PDFDocument;
  let pages: PDFPage[];
  try {
    pdfDoc = await PDFDocument.load(bytes, { updateMetadata: false });
    if (!pdfDoc.catalog) {
      throw new Error('Missing PDF catalog');
    }
    pages = pdfDoc.getPages();
  } catch (error) {
    if (isEncryptedError(error)) {
      throw new PdfProcessingError(
        'ENCRYPTED',
        `"${fileName}" is password-protected or encrypted. Unlock or decrypt the PDF before imposing it.`,
        error
      );
    }
    if (isMemoryError(error)) {
      throw new PdfProcessingError(
        'OUT_OF_MEMORY',
        `Not enough browser memory to open "${fileName}". Try closing other tabs or splitting the PDF.`,
        error
      );
    }
    throw new PdfProcessingError(
      'CORRUPTED',
      `"${fileName}" could not be parsed. The PDF may be corrupted or use an unsupported structure.`,
      error
    );
  }

  const pageCount = pages.length;

  if (pageCount === 0) {
    throw new PdfProcessingError(
      'ZERO_PAGES',
      `"${fileName}" contains 0 pages and cannot be imposed.`
    );
  }

  const pageSpecs: SourcePageSpec[] = [];
  let hasPortrait = false;
  let hasLandscape = false;
  let hasMixedDimensions = false;
  let hasAnnotations = false;
  let hasBlankPages = false;

  let firstWidth = 0;
  let firstHeight = 0;

  try {
    for (let i = 0; i < pageCount; i++) {
      const page = pages[i];
      const cropBoxPt = getEffectivePageBox(page);
      const rotationDeg = normalizeRotation(page.getRotation().angle);
      const userUnitObj = page.node.lookupMaybe(PDFName.of('UserUnit'), PDFNumber);
      const userUnit = userUnitObj ? Math.max(0.01, userUnitObj.asNumber()) : 1;

      const rawVisualWidth =
        rotationDeg === 90 || rotationDeg === 270
          ? cropBoxPt.height
          : cropBoxPt.width;
      const rawVisualHeight =
        rotationDeg === 90 || rotationDeg === 270
          ? cropBoxPt.width
          : cropBoxPt.height;

      const visualWidthPt = rawVisualWidth * userUnit;
      const visualHeightPt = rawVisualHeight * userUnit;
      const orientation = getOrientation(visualWidthPt, visualHeightPt);

      if (orientation === 'portrait') hasPortrait = true;
      if (orientation === 'landscape') hasLandscape = true;

      if (i === 0) {
        firstWidth = visualWidthPt;
        firstHeight = visualHeightPt;
      } else if (
        Math.abs(visualWidthPt - firstWidth) > 1.5 ||
        Math.abs(visualHeightPt - firstHeight) > 1.5
      ) {
        hasMixedDimensions = true;
      }

      const annots = page.node.Annots();
      if (annots && annots.size() > 0) {
        hasAnnotations = true;
      }

      const hasContents = pageHasContents(page);
      if (!hasContents) {
        hasBlankPages = true;
      }

      pageSpecs.push({
        pageNumber: i + 1,
        cropBoxPt,
        rotationDeg,
        visualWidthPt,
        visualHeightPt,
        orientation,
        hasContents,
      });
    }
  } catch (error) {
    if (isMemoryError(error)) {
      throw new PdfProcessingError(
        'OUT_OF_MEMORY',
        `Not enough browser memory while inspecting "${fileName}".`,
        error
      );
    }
    throw new PdfProcessingError(
      'CORRUPTED',
      `"${fileName}" has damaged page definitions and could not be processed.`,
      error
    );
  }

  const acroForm = pdfDoc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict);
  const hasInteractiveFormsOrAnnotations = Boolean(acroForm) || hasAnnotations;
  const hasPortraitAndLandscape = hasPortrait && hasLandscape;

  const notices: string[] = [];
  if (hasMixedDimensions) {
    notices.push(
      hasPortraitAndLandscape
        ? 'Mixed portrait and landscape page dimensions detected. Each page will scale proportionally to fit its assigned cell without cropping.'
        : 'Multiple source page dimensions detected. Each page will scale proportionally to fit its assigned cell.'
    );
  }
  if (hasInteractiveFormsOrAnnotations) {
    notices.push(
      'Interactive form fields or unflattened annotations detected. Vector Form XObject imposition preserves page contents and fonts, while interactive widgets/links are omitted.'
    );
  }
  if (hasBlankPages) {
    notices.push(
      'One or more source pages have empty content streams and will appear white in their assigned cells.'
    );
  }
  if (
    fileSizeBytes > LARGE_FILE_WARNING_BYTES ||
    pageCount > LARGE_PAGE_WARNING_COUNT
  ) {
    notices.push(
      'Large document detected. Preview thumbnails render on demand per sheet to keep memory usage low.'
    );
  }

  return {
    fileName,
    fileSizeBytes,
    pageCount,
    pageSpecs,
    hasMixedDimensions,
    hasPortraitAndLandscape,
    hasInteractiveFormsOrAnnotations,
    hasBlankPages,
    notices,
  };
}

interface OutputSideJob {
  sheetNumber: number;
  side: 'front' | 'back';
  cells: CellAssignment[];
}

function buildOutputJobList(
  plan: PhysicalSheetPlan[],
  mode: ExportMode,
  combinedOrder: CombinedOrder = 'interleaved'
): OutputSideJob[] {
  const jobs: OutputSideJob[] = [];

  if (mode === 'combined') {
    if (combinedOrder === 'interleaved') {
      for (const sheet of plan) {
        jobs.push({
          sheetNumber: sheet.sheetNumber,
          side: 'front',
          cells: sheet.front,
        });
        jobs.push({
          sheetNumber: sheet.sheetNumber,
          side: 'back',
          cells: sheet.back,
        });
      }
    } else {
      for (const sheet of plan) {
        jobs.push({
          sheetNumber: sheet.sheetNumber,
          side: 'front',
          cells: sheet.front,
        });
      }
      for (const sheet of plan) {
        jobs.push({
          sheetNumber: sheet.sheetNumber,
          side: 'back',
          cells: sheet.back,
        });
      }
    }
    return jobs;
  }

  if (mode === 'fronts') {
    for (const sheet of plan) {
      jobs.push({
        sheetNumber: sheet.sheetNumber,
        side: 'front',
        cells: sheet.front,
      });
    }
  } else {
    for (const sheet of plan) {
      jobs.push({
        sheetNumber: sheet.sheetNumber,
        side: 'back',
        cells: sheet.back,
      });
    }
  }

  return jobs;
}

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

export interface ExportImposedPdfOptions {
  sourceBytes: Uint8Array;
  fileName: string;
  pageSpecs: SourcePageSpec[];
  plan: PhysicalSheetPlan[];
  margins: MarginConfig;
  spacing?: SpacingConfig;
  grid?: GridConfig;
  orientation?: PaperOrientation;
  impositionKind?: ImpositionKind;
  bookletOptions?: BookletOptions;
  mode: ExportMode;
  combinedOrder?: CombinedOrder;
  onProgress?: (progress: ExportProgress) => void;
  signal?: AbortSignal;
}

export async function exportImposedPdf(
  options: ExportImposedPdfOptions
): Promise<Uint8Array> {
  const {
    sourceBytes,
    fileName,
    pageSpecs,
    plan,
    margins,
    spacing = DEFAULT_SPACING_MM,
    grid: gridConfig = DEFAULT_GRID_CONFIG,
    orientation = 'landscape',
    impositionKind = 'grid',
    bookletOptions = DEFAULT_BOOKLET_OPTIONS,
    mode,
    combinedOrder = 'interleaved',
    onProgress,
    signal,
  } = options;

  if (impositionKind === 'grid') {
    const marginValidation = validateMargins(
      margins,
      gridConfig,
      orientation,
      spacing
    );
    if (!marginValidation.valid) {
      throw new PdfProcessingError(
        'EXPORT_FAILED',
        marginValidation.summaryError ?? 'Margin or grid settings are invalid.'
      );
    }
  }

  if (plan.length === 0 || pageSpecs.length === 0) {
    throw new PdfProcessingError(
      'ZERO_PAGES',
      'Cannot export an imposed PDF with zero pages.'
    );
  }

  const checkAborted = () => {
    if (signal?.aborted) {
      throw new PdfProcessingError('CANCELLED', 'PDF export was cancelled.');
    }
  };

  checkAborted();

  const grid =
    impositionKind === 'booklet'
      ? computeBookletGrid()
      : computeCellGrid(margins, gridConfig, orientation, spacing);
  const jobs = buildOutputJobList(plan, mode, combinedOrder);

  const neededPageNumbers: number[] = [];
  const seen = new Set<number>();
  for (const job of jobs) {
    for (const cell of job.cells) {
      if (cell.pageNumber !== null && !seen.has(cell.pageNumber)) {
        seen.add(cell.pageNumber);
        const spec = pageSpecs[cell.pageNumber - 1];
        if (spec?.hasContents) {
          neededPageNumbers.push(cell.pageNumber);
        }
      }
    }
  }

  // Embed preparation + drawing sides + serializing PDF
  const totalSteps = Math.max(1, neededPageNumbers.length + jobs.length + 1);
  let completedSteps = 0;

  const report = (label: string) => {
    if (!onProgress) return;
    const clamped = Math.min(completedSteps, totalSteps);
    onProgress({
      completedSteps: clamped,
      totalSteps,
      percent: Math.round((clamped / totalSteps) * 100),
      label,
    });
  };

  try {
    report('Reading source PDF pages...');
    const srcDoc = await PDFDocument.load(sourceBytes, {
      updateMetadata: false,
    });
    const srcPages = srcDoc.getPages();
    const targetDoc = await PDFDocument.create();

    const baseName = fileName.replace(/\.pdf$/i, '') || 'Document';
    const nUp = gridConfig.columns * gridConfig.rows;
    targetDoc.setTitle(
      impositionKind === 'booklet'
        ? `${baseName} (A5 Booklet 2-Up)`
        : `${baseName} (${nUp}-UP Imposed)`
    );
    targetDoc.setCreator('N-UP PDF Imposer');
    targetDoc.setProducer('N-UP PDF Imposer (pdf-lib)');

    const embeddedByPageNumber = new Map<number, PDFEmbeddedPage>();

    if (neededPageNumbers.length > 0) {
      checkAborted();
      const pagesToEmbed: PDFPage[] = [];
      const boxesToEmbed: {
        left: number;
        bottom: number;
        right: number;
        top: number;
      }[] = [];

      for (const pageNum of neededPageNumbers) {
        const srcPage = srcPages[pageNum - 1];
        const spec = pageSpecs[pageNum - 1];
        if (!srcPage || !spec) continue;
        pagesToEmbed.push(srcPage);
        boxesToEmbed.push({
          left: spec.cropBoxPt.x,
          bottom: spec.cropBoxPt.y,
          right: spec.cropBoxPt.x + spec.cropBoxPt.width,
          top: spec.cropBoxPt.y + spec.cropBoxPt.height,
        });
      }

      // Batch embed via one PDFObjectCopier so shared fonts and images are copied once.
      const embeddedList = await targetDoc.embedPages(pagesToEmbed, boxesToEmbed);

      for (let i = 0; i < neededPageNumbers.length; i++) {
        checkAborted();
        const pageNum = neededPageNumbers[i];
        const embedded = embeddedList[i];
        try {
          await embedded.embed();
          embeddedByPageNumber.set(pageNum, embedded);
        } catch (err) {
          if (err instanceof MissingPageContentsEmbeddingError) {
            // Blank page without content stream -> leave its cell white.
          } else {
            throw err;
          }
        }
        completedSteps++;
        if (i % 6 === 0 || i === neededPageNumbers.length - 1) {
          report(
            `Embedding vector pages (${i + 1}/${neededPageNumbers.length})...`
          );
          await yieldToMainThread();
        }
      }
    }

    for (let jobIdx = 0; jobIdx < jobs.length; jobIdx++) {
      checkAborted();
      const job = jobs[jobIdx];
      const outPage = targetDoc.addPage([
        grid.sheetWidthPt,
        grid.sheetHeightPt,
      ]);

      for (const cell of job.cells) {
        if (cell.pageNumber === null) continue;
        const embedded = embeddedByPageNumber.get(cell.pageNumber);
        const spec = pageSpecs[cell.pageNumber - 1];
        if (!embedded || !spec) continue;

        const cellGeom = grid.cells[cell.cellIndex];
        const transform = computePdfDrawTransform(
          embedded.width,
          embedded.height,
          spec.rotationDeg,
          cellGeom.pt
        );

        outPage.drawPage(embedded, {
          x: transform.x,
          y: transform.y,
          xScale: transform.xScale,
          yScale: transform.yScale,
          rotate: degrees(transform.rotateDegrees),
        });
      }

      if (impositionKind === 'booklet' && bookletOptions.drawFoldMarks) {
        const centerX = grid.sheetWidthPt / 2;
        const tickLen = mmToPt(4);
        const markColor = rgb(0.4, 0.4, 0.4);
        outPage.drawLine({
          start: { x: centerX, y: 0 },
          end: { x: centerX, y: tickLen },
          thickness: 0.5,
          color: markColor,
          opacity: 0.85,
        });
        outPage.drawLine({
          start: { x: centerX, y: grid.sheetHeightPt - tickLen },
          end: { x: centerX, y: grid.sheetHeightPt },
          thickness: 0.5,
          color: markColor,
          opacity: 0.85,
        });
      }

      if (
        impositionKind === 'booklet' &&
        job.side === 'back' &&
        bookletOptions.duplexMode === 'long-edge'
      ) {
        outPage.setRotation(degrees(180));
      }

      completedSteps++;
      report(
        `Composing sheet ${job.sheetNumber} ${job.side} (${jobIdx + 1}/${jobs.length})...`
      );
      if (jobIdx % 2 === 1) {
        await yieldToMainThread();
      }
    }

    checkAborted();
    report('Finalizing imposed PDF...');
    await yieldToMainThread();
    const outBytes = await targetDoc.save({
      useObjectStreams: true,
      objectsPerTick: 50,
    });
    completedSteps = totalSteps;
    report('PDF ready for download.');
    return outBytes;
  } catch (error) {
    if (error instanceof PdfProcessingError) {
      throw error;
    }
    if (isMemoryError(error)) {
      throw new PdfProcessingError(
        'OUT_OF_MEMORY',
        'Insufficient browser memory while generating the imposed PDF. Try exporting Fronts and Backs separately.',
        error
      );
    }
    throw new PdfProcessingError(
      'EXPORT_FAILED',
      `Failed to generate the imposed PDF: ${
        error instanceof Error ? error.message : 'Unexpected error'
      }`,
      error
    );
  }
}
