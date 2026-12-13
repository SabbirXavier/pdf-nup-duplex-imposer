import '@fontsource/ibm-plex-sans/400.css';
import '@fontsource/ibm-plex-sans/500.css';
import '@fontsource/ibm-plex-sans/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './styles/app.css';

import {
  CombinedOrder,
  DEFAULT_GRID_CONFIG,
  DEFAULT_MARGINS_MM,
  ExportMode,
  GridConfig,
  GridValidation,
  MarginConfig,
  MarginSide,
  MarginValidation,
  PaperOrientation,
  PhysicalSheetPlan,
  SheetSide,
  buildImpositionPlan,
  formatExportFilenames,
  formatFileSize,
  getSheetDimensionsMm,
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
  gridConfig: GridConfig;
  gridValidation: GridValidation;
  orientation: PaperOrientation;
  margins: MarginConfig;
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
  gridConfig: { ...DEFAULT_GRID_CONFIG },
  gridValidation: validateGridConfig(DEFAULT_GRID_CONFIG),
  orientation: 'landscape',
  margins: { ...DEFAULT_MARGINS_MM },
  marginValidation: validateMargins(DEFAULT_MARGINS_MM, DEFAULT_GRID_CONFIG, 'landscape'),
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

// Grid & Orientation Controls
const layoutNupBadge = document.getElementById('layout-nup-badge') as HTMLSpanElement;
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

function updateStatusPill(): void {
  if (state.isLoadingPdf) {
    statusPill.dataset.state = 'working';
    statusPill.textContent = 'Reading PDF...';
    return;
  }
  if (state.isExporting) {
    statusPill.dataset.state = 'working';
    statusPill.textContent = 'Generating PDF...';
    return;
  }
  if (!state.inspection) {
    statusPill.dataset.state = 'idle';
    statusPill.textContent = 'Waiting for PDF';
    return;
  }
  if (!state.gridValidation.valid) {
    statusPill.dataset.state = 'error';
    statusPill.textContent = 'Invalid grid';
    return;
  }
  if (!state.marginValidation.valid) {
    statusPill.dataset.state = 'error';
    statusPill.textContent = 'Invalid margins';
    return;
  }
  statusPill.dataset.state = 'ready';
  statusPill.textContent = 'Ready to export';
}

function updateExportButtons(): void {
  const canExport =
    Boolean(state.sourceBytes) &&
    Boolean(state.inspection) &&
    state.plan.length > 0 &&
    state.gridValidation.valid &&
    state.marginValidation.valid &&
    !state.isLoadingPdf &&
    !state.isExporting;

  exportCombinedBtn.disabled = !canExport;
  exportFrontsBtn.disabled = !canExport;
  exportBacksBtn.disabled = !canExport;
}

function updateLayoutMeta(): void {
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

  for (const btn of gridPresetBtns) {
    const c = Number(btn.dataset.cols);
    const r = Number(btn.dataset.rows);
    btn.setAttribute('aria-pressed', String(c === columns && r === rows));
  }
}

function updatePrintingDiagram(): void {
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

function updateDashboard(): void {
  updateLayoutMeta();
  dashMarginsSummary.textContent = `${state.margins.top} / ${state.margins.bottom} / ${state.margins.left} / ${state.margins.right} mm`;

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
    updateStatusPill();
    updateExportButtons();
    return;
  }

  const summary = summarizeImposition(state.inspection.pageCount, state.gridConfig);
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

  pdfNoticesList.replaceChildren();
  if (state.inspection.notices.length > 0) {
    for (const notice of state.inspection.notices) {
      const li = document.createElement('li');
      li.textContent = notice;
      pdfNoticesList.append(li);
    }
    pdfNoticesList.hidden = false;
  } else {
    pdfNoticesList.hidden = true;
  }

  updateStatusPill();
  updateExportButtons();
}

function rebuildPlan(): void {
  if (!state.inspection || !state.gridValidation.valid) {
    state.plan = [];
    state.activeSheetIndex = 0;
    return;
  }
  state.plan = buildImpositionPlan(
    state.inspection.pageCount,
    state.gridConfig,
    state.orientation
  );
  if (state.activeSheetIndex >= state.plan.length) {
    state.activeSheetIndex = Math.max(0, state.plan.length - 1);
  }
}

function updateSheetNavigation(): void {
  const totalSheets = state.plan.length;

  if (totalSheets === 0) {
    const pagesPerSheet = state.gridConfig.columns * state.gridConfig.rows * 2;
    prevSheetBtn.disabled = true;
    nextSheetBtn.disabled = true;
    sheetCounter.textContent = 'Sample sheet';
    sheetSelect.hidden = true;
    sheetSelect.replaceChildren();
    previewSheetRange.textContent = `Pages 1–${pagesPerSheet} (preview template)`;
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
  previewSheetRange.textContent =
    start === end ? `Original page ${start}` : `Original pages ${start}–${end}`;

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
      opt.textContent = `Sheet ${s.sheetNumber} (p. ${s.startPage}–${sEnd})`;
      sheetSelect.append(opt);
    }
    sheetSelect.value = String(state.activeSheetIndex);
  } else {
    sheetSelect.hidden = true;
  }
}

function renderPreview(): void {
  if (!state.gridValidation.valid || !state.marginValidation.valid) {
    return;
  }
  sheetRenderer.render({
    inspection: state.inspection,
    plan: state.plan,
    activeSheetIndex: state.activeSheetIndex,
    margins: state.margins,
    gridConfig: state.gridConfig,
    orientation: state.orientation,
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

  if (
    Object.keys(validation.fieldErrors).length > 0 &&
    (options.revealAll || touchedMargins.size > 0)
  ) {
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
    usableAreaReadout.textContent = 'Invalid margins';
    cellAreaReadout.textContent = '—';
  }
}

function handleMarginsUpdated(options: { revealAll?: boolean; announce?: boolean } = {}): void {
  const candidate = readMarginInputs();
  const validation = validateMargins(candidate, state.gridConfig, state.orientation);
  state.marginValidation = validation;

  if (Object.keys(validation.fieldErrors).length === 0) {
    state.margins = candidate;
    syncPresetButtons(candidate);
    renderPreview();
  } else {
    syncPresetButtons(candidate);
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
      state.orientation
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
    const firstInvalid = (['top', 'bottom', 'left', 'right'] as MarginSide[]).find(
      (side) => Boolean(state.marginValidation.fieldErrors[side])
    );
    if (firstInvalid) {
      marginInputs[firstInvalid].focus();
    }
    showExportError(
      state.marginValidation.summaryError ?? 'Fix invalid margin values before exporting.'
    );
    return;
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

  const filenames = formatExportFilenames(state.inspection.fileName, state.gridConfig);
  const targetFilename = filenames[mode];

  try {
    const outputBytes = await exportImposedPdf({
      sourceBytes: state.sourceBytes,
      fileName: state.inspection.fileName,
      pageSpecs: state.inspection.pageSpecs,
      plan: state.plan,
      margins: state.margins,
      grid: state.gridConfig,
      orientation: state.orientation,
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

resetMarginsBtn.addEventListener('click', () => {
  setAllMargins(DEFAULT_MARGINS_MM.top);
});

// Event Wiring: Preview Sheet Nav & Tabs
prevSheetBtn.addEventListener('click', () => {
  if (state.activeSheetIndex > 0) {
    state.activeSheetIndex--;
    updateSheetNavigation();
    renderPreview();
  }
});

nextSheetBtn.addEventListener('click', () => {
  if (state.activeSheetIndex < state.plan.length - 1) {
    state.activeSheetIndex++;
    updateSheetNavigation();
    renderPreview();
  }
});

sheetSelect.addEventListener('change', () => {
  const nextIndex = Number(sheetSelect.value);
  if (Number.isInteger(nextIndex) && nextIndex >= 0 && nextIndex < state.plan.length) {
    state.activeSheetIndex = nextIndex;
    updateSheetNavigation();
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

  state.marginValidation = validateMargins(
    state.margins,
    state.gridConfig,
    state.orientation
  );
}

applyInitialQueryPresets();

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
applyGridValidationUI(state.gridValidation);
applyMarginValidationUI(state.marginValidation);
updateDashboard();
updateSheetNavigation();
updatePrintingDiagram();
renderPreview();
