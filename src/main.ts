import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './styles/app.css';

import {
  BookletOptions,
  CombinedOrder,
  DEFAULT_BOOKLET_OPTIONS,
  DEFAULT_GRID_CONFIG,
  DEFAULT_MARGINS_MM,
  DEFAULT_SPACING_MM,
  ExportMode,
  GridConfig,
  GridValidation,
  ImpositionKind,
  MarginConfig,
  MarginSide,
  MarginValidation,
  PaperOrientation,
  PhysicalSheetPlan,
  SheetSide,
  SpacingConfig,
  SpacingField,
  buildBookletPlan,
  buildImpositionPlan,
  formatExportFilenames,
  formatFileSize,
  getSheetDimensionsMm,
  summarizeBooklet,
  summarizeImposition,
  validateGridConfig,
  validateMargins,
} from './core/imposition';
import { PdfPreviewService } from './core/pdfPreview';
import {
  PdfProcessingError,
  SourcePdfInspection,
  exportImposedPdf,
  inspectSourcePdf,
} from './core/pdfProcessor';
import { SheetPreviewRenderer } from './ui/sheetRenderer';

interface AppState {
  sourceBytes: Uint8Array | null;
  inspection: SourcePdfInspection | null;
  plan: PhysicalSheetPlan[];
  impositionKind: ImpositionKind;
  bookletOptions: BookletOptions;
  gridConfig: GridConfig;
  gridValidation: GridValidation;
  orientation: PaperOrientation;
  margins: MarginConfig;
  spacing: SpacingConfig;
  marginValidation: MarginValidation;
  activeSheetIndex: number;
  activeSide: SheetSide;
  combinedOrder: CombinedOrder;
  showGuides: boolean;
  isLoadingPdf: boolean;
  isExporting: boolean;
  lastGeneratedUrl: string | null;
  lastGeneratedFilename: string;
}

const state: AppState = {
  sourceBytes: null,
  inspection: null,
  plan: [],
  impositionKind: 'grid',
  bookletOptions: { ...DEFAULT_BOOKLET_OPTIONS },
  gridConfig: { ...DEFAULT_GRID_CONFIG },
  gridValidation: validateGridConfig(DEFAULT_GRID_CONFIG),
  orientation: 'landscape',
  margins: { ...DEFAULT_MARGINS_MM },
  spacing: { ...DEFAULT_SPACING_MM },
  marginValidation: validateMargins(
    DEFAULT_MARGINS_MM,
    DEFAULT_GRID_CONFIG,
    'landscape',
    DEFAULT_SPACING_MM
  ),
  activeSheetIndex: 0,
  activeSide: 'front',
  combinedOrder: 'interleaved',
  showGuides: true,
  isLoadingPdf: false,
  isExporting: false,
  lastGeneratedUrl: null,
  lastGeneratedFilename: '',
};

const previewService = new PdfPreviewService();
const sheetRenderer = new SheetPreviewRenderer();
let exportAbortController: AbortController | null = null;
let uploadGeneration = 0;

// DOM Elements
const headerPaperChip = document.getElementById('header-paper-chip') as HTMLSpanElement;
const headerGridChip = document.getElementById('header-grid-chip') as HTMLSpanElement;

const dropzone = document.getElementById('dropzone') as HTMLDivElement;
const fileInput = document.getElementById('pdf-file-input') as HTMLInputElement;
const browseBtn = document.getElementById('browse-btn') as HTMLButtonElement;
const fileSummaryCard = document.getElementById('file-summary-card') as HTMLDivElement;
const summaryFilename = document.getElementById('summary-filename') as HTMLParagraphElement;
const summaryFilemeta = document.getElementById('summary-filemeta') as HTMLParagraphElement;
const removeFileBtn = document.getElementById('remove-file-btn') as HTMLButtonElement;
const replaceFileBtn = document.getElementById('replace-file-btn') as HTMLButtonElement;
const uploadErrorBox = document.getElementById('upload-error-box') as HTMLDivElement;

const statusPill = document.getElementById('imposition-status-pill') as HTMLSpanElement;
const dashOriginalPages = document.getElementById('dash-original-pages') as HTMLElement;
const dashPhysicalSheets = document.getElementById('dash-physical-sheets') as HTMLElement;
const dashFrontSides = document.getElementById('dash-front-sides') as HTMLElement;
const dashBackSides = document.getElementById('dash-back-sides') as HTMLElement;
const dashTotalImposed = document.getElementById('dash-total-imposed') as HTMLElement;
const dashFilename = document.getElementById('dash-filename') as HTMLElement;
const dashLayoutSummary = document.getElementById('dash-layout-summary') as HTMLElement;
const dashMarginsSummary = document.getElementById('dash-margins-summary') as HTMLElement;
const dashUnusedPositions = document.getElementById('dash-unused-positions') as HTMLElement;
const pdfNoticesList = document.getElementById('pdf-notices-list') as HTMLUListElement;

// Grid, Booklet & Mode Switcher Controls
const modeGridBtn = document.getElementById('mode-grid-btn') as HTMLButtonElement;
const bookletModeBtn = document.getElementById('booklet-mode-btn') as HTMLButtonElement;
const gridDashboardCard = document.getElementById('grid-dashboard-card') as HTMLElement;
const bookletDashboardCard = document.getElementById('booklet-dashboard-card') as HTMLElement;
const gridLayoutCard = document.getElementById('grid-layout-card') as HTMLElement;
const bookletSettingsCard = document.getElementById('booklet-settings-card') as HTMLElement;
const bookletScheduleCard = document.getElementById('booklet-schedule-card') as HTMLElement;
const bookletScheduleSummary = document.getElementById('booklet-schedule-summary') as HTMLSpanElement;
const bookletScheduleTbody = document.getElementById('booklet-schedule-tbody') as HTMLTableSectionElement;

const bookletStatusPill = document.getElementById('booklet-status-pill') as HTMLSpanElement;
const bookletNPages = document.getElementById('booklet-n-pages') as HTMLElement;
const bookletPaddedN = document.getElementById('booklet-padded-n') as HTMLElement;
const bookletSheetsS = document.getElementById('booklet-sheets-s') as HTMLElement;
const bookletOutputSides = document.getElementById('booklet-output-sides') as HTMLElement;
const bookletBlanksCount = document.getElementById('booklet-blanks-count') as HTMLElement;
const bookletFilename = document.getElementById('booklet-filename') as HTMLElement;
const bookletDuplexSummary = document.getElementById('booklet-duplex-summary') as HTMLElement;
const bookletNoticesList = document.getElementById('booklet-notices-list') as HTMLUListElement;

const layoutNupBadge = document.getElementById('layout-nup-badge') as HTMLSpanElement;
const bookletDuplexRadios = Array.from(
  document.querySelectorAll<HTMLInputElement>('input[name="booklet-duplex"]')
);
const bookletFoldMarksCheckbox = document.getElementById('booklet-fold-marks') as HTMLInputElement;
const marginsPanelCard = document.getElementById('margins-panel-card') as HTMLElement;
const guideFlipInstruction = document.getElementById('guide-flip-instruction') as HTMLParagraphElement;
const gridForm = document.getElementById('grid-form') as HTMLFormElement;
const gridColsInput = document.getElementById('grid-columns') as HTMLInputElement;
const gridRowsInput = document.getElementById('grid-rows') as HTMLInputElement;
const gridColsErrorEl = document.getElementById('grid-columns-error') as HTMLDivElement;
const gridRowsErrorEl = document.getElementById('grid-rows-error') as HTMLDivElement;
const gridSummaryAlert = document.getElementById('grid-summary-alert') as HTMLDivElement;
const gridCapacityReadout = document.getElementById('grid-capacity-readout') as HTMLParagraphElement;
const gridPresetBtns = Array.from(
  document.querySelectorAll<HTMLButtonElement>('.grid-preset-btn')
);
const orientationRadios = Array.from(
  document.querySelectorAll<HTMLInputElement>('input[name="sheet-orientation"]')
);

// Margins Controls
const marginsForm = document.getElementById('margins-form') as HTMLFormElement;
const resetMarginsBtn = document.getElementById('reset-margins-btn') as HTMLButtonElement;
const marginInputs: Record<MarginSide, HTMLInputElement> = {
  top: document.getElementById('margin-top') as HTMLInputElement,
  bottom: document.getElementById('margin-bottom') as HTMLInputElement,
  left: document.getElementById('margin-left') as HTMLInputElement,
  right: document.getElementById('margin-right') as HTMLInputElement,
};
const marginErrorEls: Record<MarginSide, HTMLDivElement> = {
  top: document.getElementById('margin-top-error') as HTMLDivElement,
  bottom: document.getElementById('margin-bottom-error') as HTMLDivElement,
  left: document.getElementById('margin-left-error') as HTMLDivElement,
  right: document.getElementById('margin-right-error') as HTMLDivElement,
};
const marginPresetBtns = Array.from(
  document.querySelectorAll<HTMLButtonElement>('[data-margin-preset]')
);
const spacingInputs: Record<SpacingField, HTMLInputElement> = {
  columnGap: document.getElementById('spacing-col-gap') as HTMLInputElement,
  rowGap: document.getElementById('spacing-row-gap') as HTMLInputElement,
};
const spacingErrorEls: Record<SpacingField, HTMLDivElement> = {
  columnGap: document.getElementById('spacing-col-error') as HTMLDivElement,
  rowGap: document.getElementById('spacing-row-error') as HTMLDivElement,
};
const spacingPresetBtns = Array.from(
  document.querySelectorAll<HTMLButtonElement>('[data-spacing-preset]')
);
const marginSummaryAlert = document.getElementById('margin-summary-alert') as HTMLDivElement;
const marginWarningAlert = document.getElementById('margin-warning-alert') as HTMLDivElement;
const usableAreaReadout = document.getElementById('usable-area-readout') as HTMLElement;
const cellAreaLabel = document.getElementById('cell-area-label') as HTMLElement;
const cellAreaReadout = document.getElementById('cell-area-readout') as HTMLElement;

// Export Controls
const exportCombinedBtn = document.getElementById('export-combined-btn') as HTMLButtonElement;
const exportFrontsBtn = document.getElementById('export-fronts-btn') as HTMLButtonElement;
const exportBacksBtn = document.getElementById('export-backs-btn') as HTMLButtonElement;
const combinedOrderRadios = Array.from(
  document.querySelectorAll<HTMLInputElement>('input[name="combined-order"]')
);
const exportProgressBlock = document.getElementById('export-progress-block') as HTMLDivElement;
const exportProgressEl = document.getElementById('export-progress') as HTMLProgressElement;
const exportProgressLabel = document.getElementById('export-progress-label') as HTMLSpanElement;
const exportProgressPct = document.getElementById('export-progress-pct') as HTMLSpanElement;
const cancelExportBtn = document.getElementById('cancel-export-btn') as HTMLButtonElement;
const exportErrorBox = document.getElementById('export-error-box') as HTMLDivElement;
const downloadReadyBox = document.getElementById('download-ready-box') as HTMLDivElement;
const downloadReadyInfo = document.getElementById('download-ready-info') as HTMLSpanElement;
const manualDownloadLink = document.getElementById('manual-download-link') as HTMLAnchorElement;

// Preview & Guide Controls
const prevSheetBtn = document.getElementById('prev-sheet-btn') as HTMLButtonElement;
const nextSheetBtn = document.getElementById('next-sheet-btn') as HTMLButtonElement;
const sheetCounter = document.getElementById('sheet-counter') as HTMLSpanElement;
const sheetSelect = document.getElementById('sheet-select') as HTMLSelectElement;
const previewSheetRange = document.getElementById('preview-sheet-range') as HTMLSpanElement;
const tabFront = document.getElementById('tab-front') as HTMLButtonElement;
const tabBack = document.getElementById('tab-back') as HTMLButtonElement;
const panelFront = document.getElementById('panel-front') as HTMLDivElement;
const panelBack = document.getElementById('panel-back') as HTMLDivElement;
const toggleGuides = document.getElementById('toggle-guides') as HTMLInputElement;

const guideArrangementChip = document.getElementById('guide-arrangement-chip') as HTMLSpanElement;
const diagramDimsLabel = document.getElementById('diagram-dims-label') as HTMLSpanElement;
const diagramFrontGrid = document.getElementById('diagram-front-grid') as HTMLDivElement;
const diagramBackGrid = document.getElementById('diagram-back-grid') as HTMLDivElement;
const diagramFlipLabel = document.getElementById('diagram-flip-label') as HTMLSpanElement;
const diagramCaption = document.getElementById('diagram-caption') as HTMLParagraphElement;

// Polite live announcer for deferred validation messages
const politeAnnouncer = document.createElement('div');
politeAnnouncer.setAttribute('aria-live', 'polite');
politeAnnouncer.className = 'visually-hidden';
document.body.append(politeAnnouncer);
let announceTimer: number | undefined;
const touchedMargins = new Set<MarginSide>();
const touchedSpacing = new Set<SpacingField>();
const touchedGrid = new Set<'columns' | 'rows'>();

function announceLater(message: string): void {
  window.clearTimeout(announceTimer);
  politeAnnouncer.textContent = '';
  if (!message) return;
  announceTimer = window.setTimeout(() => {
    politeAnnouncer.textContent = message;
  }, 450);
}

function showUploadError(message: string | null): void {
  if (!message) {
    uploadErrorBox.hidden = true;
    uploadErrorBox.textContent = '';
  } else {
    uploadErrorBox.textContent = message;
    uploadErrorBox.hidden = false;
  }
}

function showExportError(message: string | null): void {
  if (!message) {
    exportErrorBox.hidden = true;
    exportErrorBox.textContent = '';
  } else {
    exportErrorBox.textContent = message;
    exportErrorBox.hidden = false;
  }
}

function clearGeneratedDownload(): void {
  if (state.lastGeneratedUrl) {
    URL.revokeObjectURL(state.lastGeneratedUrl);
    state.lastGeneratedUrl = null;
  }
  state.lastGeneratedFilename = '';
  downloadReadyBox.hidden = true;
  manualDownloadLink.removeAttribute('href');
  manualDownloadLink.download = '';
}

function setStatusPills(pillState: string, text: string): void {
  for (const pill of [statusPill, bookletStatusPill]) {
    pill.dataset.state = pillState;
    pill.textContent = text;
  }
}

function updateStatusPill(): void {
  if (state.isLoadingPdf) {
    setStatusPills('working', 'Reading PDF...');
    return;
  }
  if (state.isExporting) {
    setStatusPills('working', 'Generating PDF...');
    return;
  }
  if (!state.inspection) {
    setStatusPills('idle', 'Waiting for PDF');
    return;
  }
  const isBooklet = state.impositionKind === 'booklet';
  if (!isBooklet && !state.gridValidation.valid) {
    setStatusPills('error', 'Invalid grid');
    return;
  }
  if (!isBooklet && !state.marginValidation.valid) {
    setStatusPills('error', 'Invalid margins');
    return;
  }
  setStatusPills('ready', 'Ready to export');
}

function updateExportButtons(): void {
  const isBooklet = state.impositionKind === 'booklet';
  const layoutValid =
    isBooklet || (state.gridValidation.valid && state.marginValidation.valid);
  const canExport =
    Boolean(state.sourceBytes) &&
    Boolean(state.inspection) &&
    state.plan.length > 0 &&
    layoutValid &&
    !state.isLoadingPdf &&
    !state.isExporting;

  exportCombinedBtn.disabled = !canExport;
  exportFrontsBtn.disabled = !canExport;
  exportBacksBtn.disabled = !canExport;
}

function syncLayoutModeVisibility(): void {
  const isBooklet = state.impositionKind === 'booklet';
  modeGridBtn.setAttribute('aria-pressed', String(!isBooklet));
  bookletModeBtn.setAttribute('aria-pressed', String(isBooklet));
  gridDashboardCard.hidden = isBooklet;
  gridLayoutCard.hidden = isBooklet;
  marginsPanelCard.hidden = isBooklet;
  bookletDashboardCard.hidden = !isBooklet;
  bookletSettingsCard.hidden = !isBooklet;
  bookletScheduleCard.hidden = !isBooklet;
}

function updateLayoutMeta(): void {
  syncLayoutModeVisibility();

  if (state.impositionKind === 'booklet') {
    const isLongEdge = state.bookletOptions.duplexMode === 'long-edge';
    layoutNupBadge.textContent = '2-UP BOOKLET';
    headerPaperChip.textContent = 'A4 Landscape · 297 × 210 mm';
    headerGridChip.textContent = 'A5 Booklet (2-Up Fold) · 4 pages/sheet';
    guideArrangementChip.textContent = 'Booklet · Saddle-Stitch (2-Up A5)';
    dashLayoutSummary.textContent = 'A5 Booklet · A4 Landscape';
    guideFlipInstruction.textContent = isLongEdge
      ? 'Flip on Long Edge selected: even back pages are pre-rotated 180° so tumbling over the 297 mm horizontal edge keeps facing spreads right-side up. Fold along the vertical 148.5 mm center line.'
      : 'Flip on Short Edge selected (standard booklet): turn sheets over the 210 mm vertical short edge, then fold the stack down the center at 148.5 mm.';

    for (const btn of gridPresetBtns) {
      btn.setAttribute('aria-pressed', 'false');
    }
    return;
  }

  const { columns, rows } = state.gridConfig;
  const nUp = columns * rows;
  const pagesPerSheet = nUp * 2;
  const dims = getSheetDimensionsMm(state.orientation);
  const orientLabel = state.orientation === 'portrait' ? 'Portrait' : 'Landscape';

  layoutNupBadge.textContent = `${nUp}-UP`;
  headerPaperChip.textContent = `A4 ${orientLabel} · ${dims.widthMm} × ${dims.heightMm} mm`;
  headerGridChip.textContent = `${columns} × ${rows} Grid (${nUp}-UP) · Long-edge`;
  guideArrangementChip.textContent = `Long-edge · ${columns}×${rows} (${nUp}-UP)`;
  dashLayoutSummary.textContent = `${nUp}-UP (${columns}×${rows}) · A4 ${orientLabel}`;
  cellAreaLabel.textContent = `Each cell (${columns} × ${rows})`;
  gridCapacityReadout.textContent = `${nUp} page${nUp === 1 ? '' : 's'} per side · ${pagesPerSheet} page${
    pagesPerSheet === 1 ? '' : 's'
  } per physical sheet`;
  guideFlipInstruction.textContent =
    'For A4 Landscape, turn the sheet top-to-bottom over its 297 mm horizontal edge. For A4 Portrait, turn left-to-right over its 297 mm vertical edge.';

  for (const btn of gridPresetBtns) {
    const c = Number(btn.dataset.cols);
    const r = Number(btn.dataset.rows);
    btn.setAttribute('aria-pressed', String(c === columns && r === rows));
  }
}

function updatePrintingDiagram(): void {
  if (state.impositionKind === 'booklet') {
    const sampleSheet = buildBookletPlan(4)[0];
    diagramDimsLabel.textContent = '297 × 210 mm';
    diagramFlipLabel.textContent =
      state.bookletOptions.duplexMode === 'long-edge'
        ? 'Flip over 297 mm long edge (Back pre-rotated 180°)'
        : 'Flip over 210 mm short edge (Booklet half-fold)';

    diagramFrontGrid.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';
    diagramBackGrid.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';

    const renderBookletCells = (
      container: HTMLElement,
      pageNums: (number | null)[]
    ) => {
      const frag = document.createDocumentFragment();
      for (const num of pageNums) {
        const div = document.createElement('div');
        div.className = 'diagram-cell';
        div.style.aspectRatio = '148.5 / 210';
        if (num === 1 || num === 2) div.classList.add('diagram-pair-a');
        else if (num === 3 || num === 4) div.classList.add('diagram-pair-b');
        if (num !== null) {
          const span = document.createElement('span');
          span.className = 'mono';
          span.textContent = String(num);
          div.append(span);
        }
        frag.append(div);
      }
      container.replaceChildren(frag);
    };

    renderBookletCells(
      diagramFrontGrid,
      sampleSheet.front.map((c) => c.rawPageNumber)
    );
    renderBookletCells(
      diagramBackGrid,
      sampleSheet.back.map((c) => c.rawPageNumber)
    );
    diagramCaption.innerHTML =
      'Sample 4-page booklet: fold vertically at 148.5 mm — <strong>1</strong> is the cover backing onto <strong>2</strong>, and <strong>4</strong> backs onto <strong>3</strong>.';
    return;
  }

  const { columns, rows } = state.gridConfig;
  const pagesPerSide = columns * rows;
  const sampleSheet = buildImpositionPlan(
    pagesPerSide * 2,
    state.gridConfig,
    state.orientation
  )[0];
  const dims = getSheetDimensionsMm(state.orientation);

  diagramDimsLabel.textContent = `${dims.widthMm} × ${dims.heightMm} mm`;
  diagramFlipLabel.textContent =
    state.orientation === 'portrait'
      ? 'Flip left-to-right over 297 mm vertical long edge'
      : 'Flip top-to-bottom over 297 mm horizontal long edge';

  const cellAspect = state.orientation === 'portrait' ? '210 / 297' : '297 / 420';
  const applyGridStyle = (el: HTMLElement) => {
    el.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
  };
  applyGridStyle(diagramFrontGrid);
  applyGridStyle(diagramBackGrid);

  const pairHighlightA = new Set([1, 2]);
  const secondRowFirst = 1 + 2 * columns;
  const pairHighlightB =
    rows > 1 ? new Set([secondRowFirst, secondRowFirst + 1]) : new Set<number>();

  const renderCells = (container: HTMLElement, pageNums: (number | null)[]) => {
    const frag = document.createDocumentFragment();
    for (const num of pageNums) {
      const div = document.createElement('div');
      div.className = 'diagram-cell';
      div.style.aspectRatio = cellAspect;
      if (num !== null) {
        if (pairHighlightA.has(num)) div.classList.add('diagram-pair-a');
        else if (pairHighlightB.has(num)) div.classList.add('diagram-pair-b');
        const span = document.createElement('span');
        span.className = 'mono';
        span.textContent = String(num);
        div.append(span);
      }
      frag.append(div);
    }
    container.replaceChildren(frag);
  };

  renderCells(
    diagramFrontGrid,
    sampleSheet.front.map((c) => c.rawPageNumber)
  );
  renderCells(
    diagramBackGrid,
    sampleSheet.back.map((c) => c.rawPageNumber)
  );

  if (rows > 1) {
    diagramCaption.innerHTML = `Highlighted cells align back-to-back after long-edge turn: <strong>1</strong> backs onto <strong>2</strong>, and <strong>${secondRowFirst}</strong> backs onto <strong>${
      secondRowFirst + 1
    }</strong>.`;
  } else {
    diagramCaption.innerHTML =
      'Highlighted cells align back-to-back after long-edge turn: <strong>1</strong> backs onto <strong>2</strong>.';
  }
}

function updateBookletSchedule(): void {
  if (state.impositionKind !== 'booklet') return;

  const isSample = state.inspection === null;
  const sourcePages = state.inspection?.pageCount ?? 4;
  const plan = state.inspection ? state.plan : buildBookletPlan(4);
  const sheetsCount = plan.length;
  const paddedTotal = sheetsCount * 4;
  const outputSides = sheetsCount * 2;
  const isLongEdge = state.bookletOptions.duplexMode === 'long-edge';

  bookletScheduleSummary.textContent = isSample
    ? `Sample n = 4 · N = 4 · ${sheetsCount} sheet · ${outputSides} sides`
    : `n = ${sourcePages} → N = ${paddedTotal} · S = ${sheetsCount} · ${outputSides} sides`;

  const formatSlotCell = (rawPageNumber: number, pageNumber: number | null) => {
    const td = document.createElement('td');
    td.className = 'mono';
    if (pageNumber === null) {
      const badge = document.createElement('span');
      badge.className = 'booklet-slot-blank';
      badge.textContent = `Page ${rawPageNumber} → Blank`;
      td.append(badge);
    } else {
      td.textContent = `Page ${pageNumber}`;
    }
    return td;
  };

  const frag = document.createDocumentFragment();
  for (const sheet of plan) {
    const sides: Array<{ side: SheetSide; faceLabel: string; pNum: number; cells: typeof sheet.front }> = [
      {
        side: 'front',
        faceLabel: `Sheet ${sheet.sheetNumber} — Front`,
        pNum: sheet.sheetIndex * 2 + 1,
        cells: sheet.front,
      },
      {
        side: 'back',
        faceLabel: `Sheet ${sheet.sheetNumber} — Back`,
        pNum: sheet.sheetIndex * 2 + 2,
        cells: sheet.back,
      },
    ];

    for (const entry of sides) {
      const tr = document.createElement('tr');
      const isActive =
        sheet.sheetIndex === state.activeSheetIndex && entry.side === state.activeSide;
      if (isActive) {
        tr.classList.add('is-active-side');
      }

      const tdP = document.createElement('td');
      tdP.className = 'mono';
      tdP.textContent = `p = ${entry.pNum}`;

      const tdFace = document.createElement('td');
      tdFace.textContent = entry.faceLabel;

      const leftCell = entry.cells[0];
      const rightCell = entry.cells[1];
      const tdLeft = formatSlotCell(leftCell.rawPageNumber, leftCell.pageNumber);
      const tdRight = formatSlotCell(rightCell.rawPageNumber, rightCell.pageNumber);

      const tdRot = document.createElement('td');
      tdRot.className = 'mono';
      tdRot.textContent =
        entry.side === 'back' && isLongEdge ? '180° rotated' : '0° upright';

      tr.append(tdP, tdFace, tdLeft, tdRight, tdRot);
      tr.addEventListener('click', () => {
        state.activeSheetIndex = sheet.sheetIndex;
        updateSheetNavigation();
        selectSideTab(entry.side);
        renderPreview();
        updateBookletSchedule();
      });
      frag.append(tr);
    }
  }

  bookletScheduleTbody.replaceChildren(frag);
}

function updateDashboard(): void {
  const isBooklet = state.impositionKind === 'booklet';
  updateLayoutMeta();
  const hasGap = state.spacing.columnGap > 0 || state.spacing.rowGap > 0;
  dashMarginsSummary.textContent = isBooklet
    ? 'Source margins kept'
    : hasGap
      ? `${state.margins.top}/${state.margins.bottom}/${state.margins.left}/${state.margins.right} · Gap ${state.spacing.columnGap}×${state.spacing.rowGap} mm`
      : `${state.margins.top} / ${state.margins.bottom} / ${state.margins.left} / ${state.margins.right} mm`;

  bookletDuplexSummary.textContent =
    state.bookletOptions.duplexMode === 'long-edge'
      ? 'Long Edge · 180° back'
      : 'Short Edge · 0° upright';

  if (!state.inspection) {
    dashOriginalPages.textContent = '—';
    dashPhysicalSheets.textContent = '—';
    dashFrontSides.textContent = '—';
    dashBackSides.textContent = '—';
    dashTotalImposed.textContent = '—';
    dashFilename.textContent = 'No file loaded';
    dashFilename.title = '';
    dashUnusedPositions.textContent = '—';
    pdfNoticesList.hidden = true;
    pdfNoticesList.replaceChildren();

    bookletNPages.textContent = '—';
    bookletPaddedN.textContent = '—';
    bookletSheetsS.textContent = '—';
    bookletOutputSides.textContent = '—';
    bookletBlanksCount.textContent = '—';
    bookletFilename.textContent = 'No file loaded';
    bookletFilename.title = '';
    bookletNoticesList.hidden = true;
    bookletNoticesList.replaceChildren();

    updateBookletSchedule();
    updateStatusPill();
    updateExportButtons();
    return;
  }

  const gridSummary = summarizeImposition(state.inspection.pageCount, state.gridConfig);
  const bookletSummary = summarizeBooklet(state.inspection.pageCount);
  const summary = isBooklet ? bookletSummary : gridSummary;

  dashOriginalPages.textContent = String(summary.originalPages);
  dashPhysicalSheets.textContent = String(summary.physicalSheets);
  dashFrontSides.textContent = String(summary.frontSides);
  dashBackSides.textContent = String(summary.backSides);
  dashTotalImposed.textContent = String(summary.totalImposedPages);
  dashFilename.textContent = state.inspection.fileName;
  dashFilename.title = state.inspection.fileName;
  dashUnusedPositions.textContent =
    summary.unusedPositions === 0
      ? '0 (full sheet)'
      : `${summary.unusedPositions} white cell${summary.unusedPositions === 1 ? '' : 's'}`;

  const paddedN = bookletSummary.physicalSheets * 4;
  bookletNPages.textContent = String(bookletSummary.originalPages);
  bookletPaddedN.textContent = String(paddedN);
  bookletSheetsS.textContent = String(bookletSummary.physicalSheets);
  bookletOutputSides.textContent = String(bookletSummary.totalImposedPages);
  bookletBlanksCount.textContent =
    bookletSummary.unusedPositions === 0
      ? '0 (exact multiple of 4)'
      : `${bookletSummary.unusedPositions} blank slot${bookletSummary.unusedPositions === 1 ? '' : 's'}`;
  bookletFilename.textContent = state.inspection.fileName;
  bookletFilename.title = state.inspection.fileName;

  for (const listEl of [pdfNoticesList, bookletNoticesList]) {
    listEl.replaceChildren();
    if (state.inspection.notices.length > 0) {
      for (const notice of state.inspection.notices) {
        const li = document.createElement('li');
        li.textContent = notice;
        listEl.append(li);
      }
      listEl.hidden = false;
    } else {
      listEl.hidden = true;
    }
  }

  updateBookletSchedule();
  updateStatusPill();
  updateExportButtons();
}

function rebuildPlan(): void {
  const isBooklet = state.impositionKind === 'booklet';
  if (!state.inspection || (!isBooklet && !state.gridValidation.valid)) {
    state.plan = [];
    state.activeSheetIndex = 0;
    return;
  }
  state.plan = isBooklet
    ? buildBookletPlan(state.inspection.pageCount)
    : buildImpositionPlan(
        state.inspection.pageCount,
        state.gridConfig,
        state.orientation
      );
  if (state.activeSheetIndex >= state.plan.length) {
    state.activeSheetIndex = Math.max(0, state.plan.length - 1);
  }
}

function getBookletSheetPagesLabel(sheet: PhysicalSheetPlan): string {
  const pages = [...sheet.front, ...sheet.back]
    .map((c) => c.pageNumber)
    .filter((p): p is number => p !== null)
    .sort((a, b) => a - b);
  return pages.length > 0 ? pages.join(', ') : 'Blank';
}

function updateSheetNavigation(): void {
  const totalSheets = state.plan.length;
  const isBooklet = state.impositionKind === 'booklet';

  if (totalSheets === 0) {
    const pagesPerSheet = isBooklet ? 4 : state.gridConfig.columns * state.gridConfig.rows * 2;
    prevSheetBtn.disabled = true;
    nextSheetBtn.disabled = true;
    sheetCounter.textContent = 'Sample sheet';
    sheetSelect.hidden = true;
    sheetSelect.replaceChildren();
    previewSheetRange.textContent = isBooklet
      ? 'Pages 1–4 (sample booklet sheet)'
      : `Pages 1–${pagesPerSheet} (preview template)`;
    return;
  }

  const sheet = state.plan[state.activeSheetIndex];
  const start = sheet.startPage;
  const end = Math.min(
    start + sheet.pagesPerSheet - 1,
    state.inspection?.pageCount ?? start + sheet.pagesPerSheet - 1
  );

  prevSheetBtn.disabled = state.activeSheetIndex <= 0;
  nextSheetBtn.disabled = state.activeSheetIndex >= totalSheets - 1;
  sheetCounter.textContent = `Sheet ${sheet.sheetNumber} of ${totalSheets}`;
  previewSheetRange.textContent = isBooklet
    ? `Original pages ${getBookletSheetPagesLabel(sheet)}`
    : start === end
      ? `Original page ${start}`
      : `Original pages ${start}–${end}`;

  if (totalSheets > 1) {
    sheetSelect.hidden = false;
    sheetSelect.replaceChildren();
    for (const s of state.plan) {
      const sEnd = Math.min(
        s.startPage + s.pagesPerSheet - 1,
        state.inspection?.pageCount ?? s.startPage + s.pagesPerSheet - 1
      );
      const opt = document.createElement('option');
      opt.value = String(s.sheetIndex);
      opt.textContent = isBooklet
        ? `Sheet ${s.sheetNumber} (p. ${getBookletSheetPagesLabel(s)})`
        : `Sheet ${s.sheetNumber} (p. ${s.startPage}–${sEnd})`;
      sheetSelect.append(opt);
    }
    sheetSelect.value = String(state.activeSheetIndex);
  } else {
    sheetSelect.hidden = true;
  }
}

function renderPreview(): void {
  const isBooklet = state.impositionKind === 'booklet';
  if (!isBooklet && (!state.gridValidation.valid || !state.marginValidation.valid)) {
    return;
  }
  sheetRenderer.render({
    inspection: state.inspection,
    plan: state.plan,
    activeSheetIndex: state.activeSheetIndex,
    margins: state.margins,
    spacing: state.spacing,
    gridConfig: state.gridConfig,
    orientation: state.orientation,
    impositionKind: state.impositionKind,
    bookletOptions: state.bookletOptions,
    showGuides: state.showGuides,
    previewService,
  });
}

function selectSideTab(side: SheetSide, moveFocus = false): void {
  state.activeSide = side;
  const isFront = side === 'front';

  tabFront.setAttribute('aria-selected', String(isFront));
  tabBack.setAttribute('aria-selected', String(!isFront));
  tabFront.toggleAttribute('focusgroupstart', isFront);
  tabBack.toggleAttribute('focusgroupstart', !isFront);

  if (isFront) {
    panelFront.removeAttribute('hidden');
    panelFront.setAttribute('tabindex', '0');
    panelBack.setAttribute('hidden', 'until-found');
    panelBack.removeAttribute('tabindex');
  } else {
    panelBack.removeAttribute('hidden');
    panelBack.setAttribute('tabindex', '0');
    panelFront.setAttribute('hidden', 'until-found');
    panelFront.removeAttribute('tabindex');
  }

  if (moveFocus) {
    (isFront ? tabFront : tabBack).focus();
  }
  updateBookletSchedule();
}

function linkFieldError(input: HTMLInputElement, shown: boolean): void {
  const errorId = input.dataset.error;
  if (!errorId) return;
  const ids = (input.getAttribute('aria-describedby') || '')
    .split(/\s+/)
    .filter((id) => id && id !== errorId);
  if (shown) ids.push(errorId);
  if (ids.length > 0) {
    input.setAttribute('aria-describedby', ids.join(' '));
  } else {
    input.removeAttribute('aria-describedby');
  }
}

function readMarginInputs(): MarginConfig {
  const parseField = (input: HTMLInputElement): number => {
    const raw = input.value.trim();
    if (raw === '') return Number.NaN;
    return Number(raw);
  };

  return {
    top: parseField(marginInputs.top),
    bottom: parseField(marginInputs.bottom),
    left: parseField(marginInputs.left),
    right: parseField(marginInputs.right),
  };
}

function readSpacingInputs(): SpacingConfig {
  const parseField = (input: HTMLInputElement): number => {
    const raw = input.value.trim();
    if (raw === '') return Number.NaN;
    return Number(raw);
  };

  return {
    columnGap: parseField(spacingInputs.columnGap),
    rowGap: parseField(spacingInputs.rowGap),
  };
}

function syncPresetButtons(margins: MarginConfig): void {
  for (const btn of marginPresetBtns) {
    const presetVal = Number(btn.dataset.marginPreset);
    const matches =
      margins.top === presetVal &&
      margins.bottom === presetVal &&
      margins.left === presetVal &&
      margins.right === presetVal;
    btn.setAttribute('aria-pressed', String(matches));
  }
}

function syncSpacingPresetButtons(spacing: SpacingConfig): void {
  for (const btn of spacingPresetBtns) {
    const presetVal = Number(btn.dataset.spacingPreset);
    const matches = spacing.columnGap === presetVal && spacing.rowGap === presetVal;
    btn.setAttribute('aria-pressed', String(matches));
  }
}

function applyMarginValidationUI(
  validation: MarginValidation,
  options: { revealAll?: boolean; announce?: boolean } = {}
): void {
  const sides: MarginSide[] = ['top', 'bottom', 'left', 'right'];

  for (const side of sides) {
    const input = marginInputs[side];
    const errorEl = marginErrorEls[side];
    const msg = validation.fieldErrors[side] ?? '';
    const shouldShow =
      Boolean(msg) && (options.revealAll || touchedMargins.has(side));

    input.setCustomValidity(msg);

    if (shouldShow) {
      input.classList.add('user-invalid-fallback');
      input.setAttribute('aria-invalid', 'true');
      errorEl.textContent = msg;
      linkFieldError(input, true);
    } else {
      input.classList.remove('user-invalid-fallback');
      input.setAttribute('aria-invalid', 'false');
      errorEl.textContent = '';
      linkFieldError(input, false);
    }
  }

  for (const gapKey of ['columnGap', 'rowGap'] as SpacingField[]) {
    const input = spacingInputs[gapKey];
    const errorEl = spacingErrorEls[gapKey];
    const msg = validation.spacingErrors[gapKey] ?? '';
    const shouldShow =
      Boolean(msg) && (options.revealAll || touchedSpacing.has(gapKey));

    input.setCustomValidity(msg);

    if (shouldShow) {
      input.classList.add('user-invalid-fallback');
      input.setAttribute('aria-invalid', 'true');
      errorEl.textContent = msg;
      linkFieldError(input, true);
    } else {
      input.classList.remove('user-invalid-fallback');
      input.setAttribute('aria-invalid', 'false');
      errorEl.textContent = '';
      linkFieldError(input, false);
    }
  }

  const hasAnyErrors =
    Object.keys(validation.fieldErrors).length > 0 ||
    Object.keys(validation.spacingErrors).length > 0;
  const hasAnyTouched = touchedMargins.size > 0 || touchedSpacing.size > 0;

  if (hasAnyErrors && (options.revealAll || hasAnyTouched)) {
    marginSummaryAlert.textContent = validation.summaryError ?? '';
    marginSummaryAlert.hidden = !validation.summaryError;
    if (options.announce && validation.summaryError) {
      announceLater(validation.summaryError);
    }
  } else {
    marginSummaryAlert.hidden = true;
    marginSummaryAlert.textContent = '';
  }

  if (validation.valid && validation.warning) {
    marginWarningAlert.textContent = validation.warning;
    marginWarningAlert.hidden = false;
  } else {
    marginWarningAlert.hidden = true;
    marginWarningAlert.textContent = '';
  }

  if (validation.valid) {
    usableAreaReadout.textContent = `${validation.usableWidthMm.toFixed(1)} × ${validation.usableHeightMm.toFixed(1)} mm`;
    cellAreaReadout.textContent = `${validation.cellWidthMm.toFixed(1)} × ${validation.cellHeightMm.toFixed(1)} mm`;
  } else {
    usableAreaReadout.textContent =
      Object.keys(validation.fieldErrors).length > 0
        ? 'Invalid margins'
        : `${validation.usableWidthMm.toFixed(1)} × ${validation.usableHeightMm.toFixed(1)} mm`;
    cellAreaReadout.textContent = '—';
  }
}

function handleMarginsUpdated(options: { revealAll?: boolean; announce?: boolean } = {}): void {
  const candidateMargins = readMarginInputs();
  const candidateSpacing = readSpacingInputs();
  const validation = validateMargins(
    candidateMargins,
    state.gridConfig,
    state.orientation,
    candidateSpacing
  );
  state.marginValidation = validation;

  const marginsOk = Object.keys(validation.fieldErrors).length === 0;
  const spacingOk = Object.keys(validation.spacingErrors).length === 0;
  if (marginsOk) {
    state.margins = candidateMargins;
  }
  if (spacingOk) {
    state.spacing = candidateSpacing;
  }
  syncPresetButtons(candidateMargins);
  syncSpacingPresetButtons(candidateSpacing);

  if (validation.valid) {
    renderPreview();
  }

  applyMarginValidationUI(validation, options);
  updateDashboard();
}

function applyGridValidationUI(
  validation: GridValidation,
  options: { revealAll?: boolean; announce?: boolean } = {}
): void {
  const checkDim = (
    input: HTMLInputElement,
    errEl: HTMLDivElement,
    key: 'columns' | 'rows',
    val: number
  ) => {
    const valid = Number.isInteger(val) && val >= 1 && val <= 8;
    const msg = valid ? '' : 'Enter a whole number from 1 to 8.';
    input.setCustomValidity(msg);
    const shouldShow =
      Boolean(msg) && (options.revealAll || touchedGrid.has(key));
    if (shouldShow) {
      input.classList.add('user-invalid-fallback');
      input.setAttribute('aria-invalid', 'true');
      errEl.textContent = msg;
      linkFieldError(input, true);
    } else {
      input.classList.remove('user-invalid-fallback');
      input.setAttribute('aria-invalid', 'false');
      errEl.textContent = '';
      linkFieldError(input, false);
    }
  };

  checkDim(
    gridColsInput,
    gridColsErrorEl,
    'columns',
    Number(gridColsInput.value.trim() || 'NaN')
  );
  checkDim(
    gridRowsInput,
    gridRowsErrorEl,
    'rows',
    Number(gridRowsInput.value.trim() || 'NaN')
  );

  if (!validation.valid && (options.revealAll || touchedGrid.size > 0)) {
    gridSummaryAlert.textContent = validation.error ?? '';
    gridSummaryAlert.hidden = !validation.error;
    if (options.announce && validation.error) {
      announceLater(validation.error);
    }
  } else {
    gridSummaryAlert.hidden = true;
    gridSummaryAlert.textContent = '';
  }
}

function handleGridOrOrientationUpdated(
  options: { revealAll?: boolean; announce?: boolean } = {}
): void {
  state.impositionKind = 'grid';
  const colsRaw = gridColsInput.value.trim();
  const rowsRaw = gridRowsInput.value.trim();
  const candidateGrid: GridConfig = {
    columns: colsRaw === '' ? Number.NaN : Number(colsRaw),
    rows: rowsRaw === '' ? Number.NaN : Number(rowsRaw),
  };

  const validation = validateGridConfig(candidateGrid);
  state.gridValidation = validation;
  applyGridValidationUI(validation, options);

  if (validation.valid) {
    state.gridConfig = {
      columns: validation.columns,
      rows: validation.rows,
    };
    state.marginValidation = validateMargins(
      state.margins,
      state.gridConfig,
      state.orientation,
      state.spacing
    );
    applyMarginValidationUI(state.marginValidation);
    rebuildPlan();
    updateDashboard();
    updateSheetNavigation();
    updatePrintingDiagram();
    renderPreview();
  } else {
    updateDashboard();
  }
}

function setGridPreset(columns: number, rows: number): void {
  gridColsInput.value = String(columns);
  gridRowsInput.value = String(rows);
  touchedGrid.add('columns');
  touchedGrid.add('rows');
  handleGridOrOrientationUpdated({ revealAll: true });
}

function setAllMargins(valueMm: number): void {
  const sides: MarginSide[] = ['top', 'bottom', 'left', 'right'];
  for (const side of sides) {
    marginInputs[side].value = String(valueMm);
    touchedMargins.add(side);
  }
  handleMarginsUpdated({ revealAll: true });
}

function setAllSpacing(valueMm: number): void {
  spacingInputs.columnGap.value = String(valueMm);
  spacingInputs.rowGap.value = String(valueMm);
  touchedSpacing.add('columnGap');
  touchedSpacing.add('rowGap');
  handleMarginsUpdated({ revealAll: true });
}

async function handleSelectedFile(file: File | null | undefined): Promise<void> {
  if (!file) return;

  showUploadError(null);
  showExportError(null);
  clearGeneratedDownload();

  const looksLikePdf =
    file.name.toLowerCase().endsWith('.pdf') ||
    file.type === 'application/pdf' ||
    file.type === 'application/x-pdf';

  if (!looksLikePdf) {
    showUploadError(
      `"${file.name}" is not a PDF file. Only .pdf documents are accepted.`
    );
    return;
  }

  const currentUpload = ++uploadGeneration;
  state.isLoadingPdf = true;
  updateStatusPill();
  updateExportButtons();

  try {
    const buffer = await file.arrayBuffer();
    if (currentUpload !== uploadGeneration) return;

    const bytes = new Uint8Array(buffer);
    const inspection = await inspectSourcePdf(bytes, file.name, file.size);
    if (currentUpload !== uploadGeneration) return;

    const previewPageCount = await previewService.loadDocument(bytes);
    if (currentUpload !== uploadGeneration) return;

    if (previewPageCount > 0 && previewPageCount !== inspection.pageCount) {
      inspection.notices.push(
        `Preview engine reported ${previewPageCount} pages while structural inspection found ${inspection.pageCount}.`
      );
    }

    state.sourceBytes = bytes;
    state.inspection = inspection;
    state.activeSheetIndex = 0;
    rebuildPlan();

    summaryFilename.textContent = inspection.fileName;
    summaryFilename.title = inspection.fileName;
    summaryFilemeta.textContent = `${inspection.pageCount} page${
      inspection.pageCount === 1 ? '' : 's'
    } · ${formatFileSize(inspection.fileSizeBytes)}`;

    dropzone.hidden = true;
    fileSummaryCard.hidden = false;

    state.isLoadingPdf = false;
    updateDashboard();
    updateSheetNavigation();
    renderPreview();
  } catch (error) {
    if (currentUpload !== uploadGeneration) return;
    state.isLoadingPdf = false;

    let message = 'Unable to load the selected PDF file.';
    if (error instanceof PdfProcessingError) {
      message = error.message;
    } else if (error instanceof Error) {
      if (/password/i.test(error.message)) {
        message = `"${file.name}" is password-protected. Unlock it before uploading.`;
      } else if (/invalid pdf/i.test(error.message)) {
        message = `"${file.name}" appears to be damaged or not a valid PDF.`;
      } else {
        message = error.message;
      }
    }

    showUploadError(message);
    updateDashboard();
  }
}

async function resetUploadedFile(): Promise<void> {
  uploadGeneration++;
  if (exportAbortController) {
    exportAbortController.abort();
    exportAbortController = null;
  }
  await previewService.dispose();

  state.sourceBytes = null;
  state.inspection = null;
  state.plan = [];
  state.activeSheetIndex = 0;
  state.isLoadingPdf = false;
  state.isExporting = false;

  fileInput.value = '';
  dropzone.hidden = false;
  fileSummaryCard.hidden = true;
  exportProgressBlock.hidden = true;
  showUploadError(null);
  showExportError(null);
  clearGeneratedDownload();

  updateDashboard();
  updateSheetNavigation();
  renderPreview();
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  clearGeneratedDownload();

  const url = URL.createObjectURL(blob);
  state.lastGeneratedUrl = url;
  state.lastGeneratedFilename = filename;

  manualDownloadLink.href = url;
  manualDownloadLink.download = filename;
  downloadReadyInfo.textContent = `${filename} (${formatFileSize(blob.size)})`;
  downloadReadyBox.hidden = false;

  try {
    const tempLink = document.createElement('a');
    tempLink.href = url;
    tempLink.download = filename;
    tempLink.rel = 'noopener';
    tempLink.style.display = 'none';
    document.body.append(tempLink);
    tempLink.click();
    tempLink.remove();
  } catch (error) {
    throw new PdfProcessingError(
      'EXPORT_FAILED',
      `Automatic download was blocked by the browser. Use the "Save PDF again" button below to save ${filename}.`,
      error
    );
  }
}

async function runExport(mode: ExportMode): Promise<void> {
  showExportError(null);

  if (!state.sourceBytes || !state.inspection || state.plan.length === 0) {
    showExportError('Upload a valid PDF file before exporting.');
    return;
  }

  const isBooklet = state.impositionKind === 'booklet';
  if (!isBooklet) {
    handleGridOrOrientationUpdated({ revealAll: true, announce: true });
    handleMarginsUpdated({ revealAll: true, announce: true });

    if (!state.gridValidation.valid) {
      gridColsInput.focus();
      showExportError(
        state.gridValidation.error ?? 'Fix invalid grid rows/columns before exporting.'
      );
      return;
    }

    if (!state.marginValidation.valid) {
      const firstInvalidMargin = (['top', 'bottom', 'left', 'right'] as MarginSide[]).find(
        (side) => Boolean(state.marginValidation.fieldErrors[side])
      );
      const firstInvalidSpacing = (['columnGap', 'rowGap'] as SpacingField[]).find(
        (gapKey) => Boolean(state.marginValidation.spacingErrors[gapKey])
      );
      if (firstInvalidMargin) {
        marginInputs[firstInvalidMargin].focus();
      } else if (firstInvalidSpacing) {
        spacingInputs[firstInvalidSpacing].focus();
      }
      showExportError(
        state.marginValidation.summaryError ?? 'Fix invalid margin or spacing values before exporting.'
      );
      return;
    }
  }

  state.isExporting = true;
  exportAbortController = new AbortController();
  updateStatusPill();
  updateExportButtons();

  exportProgressBlock.hidden = false;
  exportProgressEl.value = 0;
  exportProgressPct.textContent = '0%';
  exportProgressLabel.textContent = 'Starting imposition...';
  cancelExportBtn.hidden = false;

  const filenames = formatExportFilenames(
    state.inspection.fileName,
    state.gridConfig,
    state.impositionKind
  );
  const targetFilename = filenames[mode];

  try {
    const outputBytes = await exportImposedPdf({
      sourceBytes: state.sourceBytes,
      fileName: state.inspection.fileName,
      pageSpecs: state.inspection.pageSpecs,
      plan: state.plan,
      margins: state.margins,
      spacing: state.spacing,
      grid: state.gridConfig,
      orientation: state.orientation,
      impositionKind: state.impositionKind,
      bookletOptions: state.bookletOptions,
      mode,
      combinedOrder: state.combinedOrder,
      signal: exportAbortController.signal,
      onProgress: (progress) => {
        exportProgressEl.value = progress.percent;
        exportProgressPct.textContent = `${progress.percent}%`;
        exportProgressLabel.textContent = progress.label;
      },
    });

    const copyBuffer = new Uint8Array(outputBytes.byteLength);
    copyBuffer.set(outputBytes);
    const blob = new Blob([copyBuffer.buffer], { type: 'application/pdf' });

    triggerBrowserDownload(blob, targetFilename);
    exportProgressEl.value = 100;
    exportProgressPct.textContent = '100%';
    exportProgressLabel.textContent = `Saved ${targetFilename}`;
  } catch (error) {
    if (error instanceof PdfProcessingError && error.code === 'CANCELLED') {
      exportProgressLabel.textContent = 'Export cancelled.';
      exportProgressEl.value = 0;
      exportProgressPct.textContent = '0%';
    } else {
      const msg =
        error instanceof Error
          ? error.message
          : 'Failed to generate or download the imposed PDF.';
      showExportError(msg);
      exportProgressLabel.textContent = 'Export failed.';
    }
  } finally {
    state.isExporting = false;
    exportAbortController = null;
    cancelExportBtn.hidden = true;
    updateStatusPill();
    updateExportButtons();
  }
}

// Event Wiring: Upload & Drag-and-drop
browseBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  fileInput.click();
});

replaceFileBtn.addEventListener('click', () => {
  fileInput.click();
});

removeFileBtn.addEventListener('click', () => {
  void resetUploadedFile();
});

dropzone.addEventListener('click', () => {
  fileInput.click();
});

dropzone.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fileInput.click();
  }
});

fileInput.addEventListener('change', () => {
  const file = fileInput.files?.[0];
  if (file) {
    void handleSelectedFile(file);
  }
});

dropzone.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dropzone.classList.add('is-dragover');
});

dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  if (e.dataTransfer) {
    e.dataTransfer.dropEffect = 'copy';
  }
  dropzone.classList.add('is-dragover');
});

dropzone.addEventListener('dragleave', (e) => {
  if (!dropzone.contains(e.relatedTarget as Node | null)) {
    dropzone.classList.remove('is-dragover');
  }
});

dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('is-dragover');
  const file = e.dataTransfer?.files?.[0];
  if (file) {
    void handleSelectedFile(file);
  }
});

window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  if (!dropzone.contains(e.target as Node | null)) {
    e.preventDefault();
  }
});

// Event Wiring: Grid & Orientation
gridForm.addEventListener('submit', (e) => {
  e.preventDefault();
  handleGridOrOrientationUpdated({ revealAll: true, announce: true });
});

gridColsInput.addEventListener('input', () => {
  handleGridOrOrientationUpdated({ revealAll: false, announce: false });
});
gridColsInput.addEventListener('blur', () => {
  touchedGrid.add('columns');
  handleGridOrOrientationUpdated({ revealAll: false, announce: true });
});

gridRowsInput.addEventListener('input', () => {
  handleGridOrOrientationUpdated({ revealAll: false, announce: false });
});
gridRowsInput.addEventListener('blur', () => {
  touchedGrid.add('rows');
  handleGridOrOrientationUpdated({ revealAll: false, announce: true });
});

for (const btn of gridPresetBtns) {
  btn.addEventListener('click', () => {
    const c = Number(btn.dataset.cols);
    const r = Number(btn.dataset.rows);
    if (Number.isInteger(c) && Number.isInteger(r)) {
      setGridPreset(c, r);
    }
  });
}

for (const radio of orientationRadios) {
  radio.addEventListener('change', () => {
    if (radio.checked) {
      state.orientation = radio.value === 'portrait' ? 'portrait' : 'landscape';
      handleGridOrOrientationUpdated();
    }
  });
}

function activateGridMode(): void {
  state.impositionKind = 'grid';
  rebuildPlan();
  updateDashboard();
  updateSheetNavigation();
  updatePrintingDiagram();
  renderPreview();
}

function activateBookletMode(): void {
  state.impositionKind = 'booklet';
  rebuildPlan();
  updateDashboard();
  updateSheetNavigation();
  updatePrintingDiagram();
  renderPreview();
}

modeGridBtn.addEventListener('click', () => {
  activateGridMode();
});

bookletModeBtn.addEventListener('click', () => {
  activateBookletMode();
});

for (const radio of bookletDuplexRadios) {
  radio.addEventListener('change', () => {
    if (radio.checked) {
      state.bookletOptions = {
        ...state.bookletOptions,
        duplexMode: radio.value === 'long-edge' ? 'long-edge' : 'short-edge',
      };
      updateDashboard();
      updatePrintingDiagram();
      renderPreview();
    }
  });
}

bookletFoldMarksCheckbox.addEventListener('change', () => {
  state.bookletOptions = {
    ...state.bookletOptions,
    drawFoldMarks: bookletFoldMarksCheckbox.checked,
  };
  renderPreview();
});

// Event Wiring: Margins
marginsForm.addEventListener('submit', (e) => {
  e.preventDefault();
  handleMarginsUpdated({ revealAll: true, announce: true });
});

for (const side of ['top', 'bottom', 'left', 'right'] as MarginSide[]) {
  const input = marginInputs[side];
  input.addEventListener('input', () => {
    handleMarginsUpdated({ revealAll: false, announce: false });
  });
  input.addEventListener('blur', () => {
    touchedMargins.add(side);
    handleMarginsUpdated({ revealAll: false, announce: true });
  });
}

for (const btn of marginPresetBtns) {
  btn.addEventListener('click', () => {
    const val = Number(btn.dataset.marginPreset);
    if (Number.isFinite(val)) {
      setAllMargins(val);
    }
  });
}

for (const gapKey of ['columnGap', 'rowGap'] as SpacingField[]) {
  const input = spacingInputs[gapKey];
  input.addEventListener('input', () => {
    handleMarginsUpdated({ revealAll: false, announce: false });
  });
  input.addEventListener('blur', () => {
    touchedSpacing.add(gapKey);
    handleMarginsUpdated({ revealAll: false, announce: true });
  });
}

for (const btn of spacingPresetBtns) {
  btn.addEventListener('click', () => {
    const val = Number(btn.dataset.spacingPreset);
    if (Number.isFinite(val)) {
      setAllSpacing(val);
    }
  });
}

resetMarginsBtn.addEventListener('click', () => {
  for (const side of ['top', 'bottom', 'left', 'right'] as MarginSide[]) {
    marginInputs[side].value = String(DEFAULT_MARGINS_MM[side]);
    touchedMargins.add(side);
  }
  spacingInputs.columnGap.value = String(DEFAULT_SPACING_MM.columnGap);
  spacingInputs.rowGap.value = String(DEFAULT_SPACING_MM.rowGap);
  touchedSpacing.add('columnGap');
  touchedSpacing.add('rowGap');
  handleMarginsUpdated({ revealAll: true });
});

// Event Wiring: Preview Sheet Nav & Tabs
prevSheetBtn.addEventListener('click', () => {
  if (state.activeSheetIndex > 0) {
    state.activeSheetIndex--;
    updateSheetNavigation();
    updateBookletSchedule();
    renderPreview();
  }
});

nextSheetBtn.addEventListener('click', () => {
  if (state.activeSheetIndex < state.plan.length - 1) {
    state.activeSheetIndex++;
    updateSheetNavigation();
    updateBookletSchedule();
    renderPreview();
  }
});

sheetSelect.addEventListener('change', () => {
  const nextIndex = Number(sheetSelect.value);
  if (Number.isInteger(nextIndex) && nextIndex >= 0 && nextIndex < state.plan.length) {
    state.activeSheetIndex = nextIndex;
    updateSheetNavigation();
    updateBookletSchedule();
    renderPreview();
  }
});

tabFront.addEventListener('click', () => selectSideTab('front'));
tabBack.addEventListener('click', () => selectSideTab('back'));

const handleTabKeydown = (e: KeyboardEvent) => {
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === 'Home' || e.key === 'End') {
    e.preventDefault();
    const nextSide: SheetSide =
      e.key === 'Home'
        ? 'front'
        : e.key === 'End'
          ? 'back'
          : state.activeSide === 'front'
            ? 'back'
            : 'front';
    selectSideTab(nextSide, true);
  }
};

tabFront.addEventListener('keydown', handleTabKeydown);
tabBack.addEventListener('keydown', handleTabKeydown);

panelFront.addEventListener('beforematch', () => selectSideTab('front'));
panelBack.addEventListener('beforematch', () => selectSideTab('back'));

toggleGuides.addEventListener('change', () => {
  state.showGuides = toggleGuides.checked;
  renderPreview();
});

// Event Wiring: Export
for (const radio of combinedOrderRadios) {
  radio.addEventListener('change', () => {
    if (radio.checked) {
      state.combinedOrder = radio.value === 'grouped' ? 'grouped' : 'interleaved';
    }
  });
}

exportCombinedBtn.addEventListener('click', () => void runExport('combined'));
exportFrontsBtn.addEventListener('click', () => void runExport('fronts'));
exportBacksBtn.addEventListener('click', () => void runExport('backs'));
cancelExportBtn.addEventListener('click', () => {
  exportAbortController?.abort();
});

// Initial render — support optional preset query parameters (?cols=2&rows=2&orient=portrait&margin=3&order=grouped)
function applyInitialQueryPresets(): void {
  const params = new URLSearchParams(window.location.search);
  const colsParam = Number(params.get('cols'));
  const rowsParam = Number(params.get('rows'));
  if (
    Number.isInteger(colsParam) &&
    colsParam >= 1 &&
    colsParam <= 8 &&
    Number.isInteger(rowsParam) &&
    rowsParam >= 1 &&
    rowsParam <= 8
  ) {
    state.gridConfig = { columns: colsParam, rows: rowsParam };
    state.gridValidation = validateGridConfig(state.gridConfig);
    gridColsInput.value = String(colsParam);
    gridRowsInput.value = String(rowsParam);
  }

  const orientParam = params.get('orient');
  if (orientParam === 'portrait' || orientParam === 'landscape') {
    state.orientation = orientParam;
    for (const r of orientationRadios) {
      r.checked = r.value === orientParam;
    }
  }

  const marginParam = params.get('margin');
  if (marginParam !== null) {
    const m = Number(marginParam);
    if (Number.isFinite(m) && m >= 0) {
      const candidate = { top: m, bottom: m, left: m, right: m };
      const val = validateMargins(candidate, state.gridConfig, state.orientation);
      if (val.valid) {
        state.margins = candidate;
        for (const side of ['top', 'bottom', 'left', 'right'] as MarginSide[]) {
          marginInputs[side].value = String(m);
        }
      }
    }
  }

  const orderParam = params.get('order');
  if (orderParam === 'grouped' || orderParam === 'interleaved') {
    state.combinedOrder = orderParam;
    for (const r of combinedOrderRadios) {
      r.checked = r.value === orderParam;
    }
  }

  const modeParam = params.get('mode');
  if (modeParam === 'booklet') {
    state.impositionKind = 'booklet';
  }

  const gapParam = params.get('gap');
  const colGapParam = params.get('colgap');
  const rowGapParam = params.get('rowgap');
  const candidateSpacing: SpacingConfig = { ...state.spacing };
  if (gapParam !== null && Number.isFinite(Number(gapParam)) && Number(gapParam) >= 0) {
    candidateSpacing.columnGap = Number(gapParam);
    candidateSpacing.rowGap = Number(gapParam);
  }
  if (colGapParam !== null && Number.isFinite(Number(colGapParam)) && Number(colGapParam) >= 0) {
    candidateSpacing.columnGap = Number(colGapParam);
  }
  if (rowGapParam !== null && Number.isFinite(Number(rowGapParam)) && Number(rowGapParam) >= 0) {
    candidateSpacing.rowGap = Number(rowGapParam);
  }
  if (
    validateMargins(state.margins, state.gridConfig, state.orientation, candidateSpacing).valid
  ) {
    state.spacing = candidateSpacing;
    spacingInputs.columnGap.value = String(candidateSpacing.columnGap);
    spacingInputs.rowGap.value = String(candidateSpacing.rowGap);
  }

  state.marginValidation = validateMargins(
    state.margins,
    state.gridConfig,
    state.orientation,
    state.spacing
  );
}

applyInitialQueryPresets();

for (const bookletLink of document.querySelectorAll<HTMLButtonElement>('[data-apply-booklet]')) {
  bookletLink.addEventListener('click', () => {
    activateBookletMode();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}

for (const presetLink of document.querySelectorAll<HTMLButtonElement>('[data-apply-grid]')) {
  presetLink.addEventListener('click', () => {
    const c = Number(presetLink.dataset.cols);
    const r = Number(presetLink.dataset.rows);
    const o = presetLink.dataset.orient;
    if (o === 'portrait' || o === 'landscape') {
      state.orientation = o;
      for (const radio of orientationRadios) {
        radio.checked = radio.value === o;
      }
    }
    if (Number.isInteger(c) && Number.isInteger(r)) {
      setGridPreset(c, r);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  });
}

syncPresetButtons(state.margins);
syncSpacingPresetButtons(state.spacing);
applyGridValidationUI(state.gridValidation);
applyMarginValidationUI(state.marginValidation);
updateDashboard();
updateSheetNavigation();
updatePrintingDiagram();
renderPreview();
