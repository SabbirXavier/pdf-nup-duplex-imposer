import {
  CellAssignment,
  GridConfig,
  MarginConfig,
  PaperOrientation,
  PhysicalSheetPlan,
  SheetGridGeometry,
  SheetSide,
  buildImpositionPlan,
  computeCellGrid,
  computePlacedPageBox,
  ptToMm,
} from '../core/imposition';
import { PdfPreviewService } from '../core/pdfPreview';
import { SourcePdfInspection } from '../core/pdfProcessor';

export interface SheetRenderContext {
  inspection: SourcePdfInspection | null;
  plan: PhysicalSheetPlan[];
  activeSheetIndex: number;
  margins: MarginConfig;
  gridConfig: GridConfig;
  orientation: PaperOrientation;
  showGuides: boolean;
  previewService: PdfPreviewService;
}

function formatSequenceByRows(
  cells: CellAssignment[],
  columns: number,
  rows: number
): string {
  const rowParts: string[] = [];
  for (let r = 0; r < rows; r++) {
    const slice = cells
      .slice(r * columns, (r + 1) * columns)
      .map((c) => (c.pageNumber !== null ? String(c.pageNumber) : '—'))
      .join(', ');
    rowParts.push(`R${r + 1} [${slice}]`);
  }
  return rowParts.join(' · ');
}

function orientationLabel(orientation: 'portrait' | 'landscape' | 'square'): string {
  if (orientation === 'portrait') return 'Portrait';
  if (orientation === 'landscape') return 'Landscape';
  return 'Square';
}

function orientationShort(orientation: 'portrait' | 'landscape' | 'square'): string {
  if (orientation === 'portrait') return 'P';
  if (orientation === 'landscape') return 'L';
  return 'Sq';
}

export class SheetPreviewRenderer {
  private renderToken = 0;

  public render(ctx: SheetRenderContext): void {
    const token = ++this.renderToken;
    const grid = computeCellGrid(ctx.margins, ctx.gridConfig, ctx.orientation);
    const pagesPerSide = ctx.gridConfig.columns * ctx.gridConfig.rows;
    const templatePlan = buildImpositionPlan(
      pagesPerSide * 2,
      ctx.gridConfig,
      ctx.orientation
    )[0];

    const activeSheet =
      ctx.plan.length > 0
        ? ctx.plan[Math.min(ctx.activeSheetIndex, ctx.plan.length - 1)]
        : templatePlan;

    const isTemplate = ctx.inspection === null;

    this.renderSide(
      'front',
      activeSheet.front,
      grid,
      ctx.margins,
      ctx.inspection,
      ctx.showGuides,
      ctx.previewService,
      isTemplate,
      token
    );
    this.renderSide(
      'back',
      activeSheet.back,
      grid,
      ctx.margins,
      ctx.inspection,
      ctx.showGuides,
      ctx.previewService,
      isTemplate,
      token
    );

    const sheetSizeLabel = `${grid.sheetWidthMm} × ${grid.sheetHeightMm} mm · A4 ${
      ctx.orientation === 'portrait' ? 'Portrait' : 'Landscape'
    } · ${ctx.gridConfig.columns}×${ctx.gridConfig.rows} (${pagesPerSide}-UP)`;

    const frontLabel = document.getElementById('front-sequence-label');
    if (frontLabel) {
      const seq = formatSequenceByRows(
        activeSheet.front,
        ctx.gridConfig.columns,
        ctx.gridConfig.rows
      );
      frontLabel.textContent = isTemplate
        ? `Sample Front: ${seq}`
        : `Front (Sheet ${activeSheet.sheetNumber}): ${seq}`;
    }

    const backLabel = document.getElementById('back-sequence-label');
    if (backLabel) {
      const seq = formatSequenceByRows(
        activeSheet.back,
        ctx.gridConfig.columns,
        ctx.gridConfig.rows
      );
      backLabel.textContent = isTemplate
        ? `Sample Back: ${seq}`
        : `Back (Sheet ${activeSheet.sheetNumber}): ${seq}`;
    }

    const frontDims = document.getElementById('front-sheet-dims');
    if (frontDims) frontDims.textContent = sheetSizeLabel;

    const backDims = document.getElementById('back-sheet-dims');
    if (backDims) {
      backDims.textContent = `${sheetSizeLabel} · Long-edge flipped`;
    }
  }

  private renderSide(
    side: SheetSide,
    cells: CellAssignment[],
    grid: SheetGridGeometry,
    margins: MarginConfig,
    inspection: SourcePdfInspection | null,
    showGuides: boolean,
    previewService: PdfPreviewService,
    isTemplate: boolean,
    token: number
  ): void {
    const sheetEl = document.getElementById(`sheet-canvas-${side}`);
    if (!sheetEl) return;

    const isPortraitSheet = grid.orientation === 'portrait';
    sheetEl.style.aspectRatio = `${grid.sheetWidthMm} / ${grid.sheetHeightMm}`;
    sheetEl.style.maxWidth = isPortraitSheet ? '620px' : '920px';
    sheetEl.classList.toggle('hide-guides', !showGuides);
    sheetEl.classList.toggle(
      'is-dense-grid',
      grid.columns >= 5 || grid.rows >= 4 || grid.columns * grid.rows >= 12
    );

    const marginOverlay = sheetEl.querySelector<HTMLElement>('[data-margin-box]');
    if (marginOverlay) {
      const leftPct = (grid.usableAreaMm.x / grid.sheetWidthMm) * 100;
      const topPct = (grid.usableAreaMm.yFromTop / grid.sheetHeightMm) * 100;
      const widthPct = (grid.usableAreaMm.width / grid.sheetWidthMm) * 100;
      const heightPct = (grid.usableAreaMm.height / grid.sheetHeightMm) * 100;

      marginOverlay.style.left = `${leftPct}%`;
      marginOverlay.style.top = `${topPct}%`;
      marginOverlay.style.width = `${widthPct}%`;
      marginOverlay.style.height = `${heightPct}%`;
      marginOverlay.replaceChildren();
    }

    let marginTagsWrap = sheetEl.querySelector<HTMLElement>('.sheet-margin-tags');
    if (!marginTagsWrap) {
      marginTagsWrap = document.createElement('div');
      marginTagsWrap.className = 'sheet-margin-tags';
      sheetEl.append(marginTagsWrap);
    }
    marginTagsWrap.replaceChildren();
    const tags: { cls: string; text: string }[] = [
      { cls: 'margin-tag margin-tag-top', text: `T ${margins.top} mm` },
      { cls: 'margin-tag margin-tag-bottom', text: `B ${margins.bottom} mm` },
      { cls: 'margin-tag margin-tag-left', text: `L ${margins.left} mm` },
      { cls: 'margin-tag margin-tag-right', text: `R ${margins.right} mm` },
    ];
    for (const tag of tags) {
      const span = document.createElement('span');
      span.className = tag.cls;
      span.textContent = tag.text;
      marginTagsWrap.append(span);
    }

    const cellsLayer = sheetEl.querySelector<HTMLElement>('[data-cells-layer]');
    if (!cellsLayer) return;

    const thumbResolution =
      grid.columns * grid.rows >= 16 ? 420 : 640;

    const fragment = document.createDocumentFragment();

    for (const assignment of cells) {
      const geom = grid.cells[assignment.cellIndex];
      const cellEl = document.createElement('div');
      cellEl.className = 'sheet-cell';
      cellEl.dataset.row = String(assignment.row + 1);
      cellEl.dataset.col = String(assignment.col + 1);

      cellEl.style.left = `${(geom.mm.x / grid.sheetWidthMm) * 100}%`;
      cellEl.style.top = `${(geom.mm.yFromTop / grid.sheetHeightMm) * 100}%`;
      cellEl.style.width = `${(geom.mm.width / grid.sheetWidthMm) * 100}%`;
      cellEl.style.height = `${(geom.mm.height / grid.sheetHeightMm) * 100}%`;

      if (isTemplate) {
        const tpl = document.createElement('div');
        tpl.className = 'cell-template-preview';
        const num = document.createElement('span');
        num.className = 'cell-template-num';
        num.textContent = `Page ${assignment.rawPageNumber}`;
        const sub = document.createElement('span');
        sub.className = 'cell-template-formula';
        sub.textContent = `R${assignment.row + 1} · C${assignment.col + 1}`;
        tpl.append(num, sub);
        cellEl.append(tpl);
        fragment.append(cellEl);
        continue;
      }

      if (assignment.pageNumber === null) {
        cellEl.classList.add('is-empty');
        cellEl.dataset.empty = 'true';
        const emptyLabel = document.createElement('span');
        emptyLabel.className = 'cell-empty-label cell-guide-chrome';
        emptyLabel.textContent = 'Unused';
        cellEl.append(emptyLabel);
        fragment.append(cellEl);
        continue;
      }

      const pageNum = assignment.pageNumber;
      const spec = inspection?.pageSpecs[pageNum - 1];
      if (!spec) {
        fragment.append(cellEl);
        continue;
      }

      cellEl.dataset.pageNumber = String(pageNum);

      const placed = computePlacedPageBox(
        spec.visualWidthPt,
        spec.visualHeightPt,
        geom.mm.width,
        geom.mm.height,
        0,
        0
      );

      const frameEl = document.createElement('div');
      frameEl.className = 'placed-page-frame';
      frameEl.style.left = `${(placed.x / geom.mm.width) * 100}%`;
      frameEl.style.top = `${(placed.y / geom.mm.height) * 100}%`;
      frameEl.style.width = `${(placed.width / geom.mm.width) * 100}%`;
      frameEl.style.height = `${(placed.height / geom.mm.height) * 100}%`;

      if (spec.hasContents) {
        const cachedUrl = previewService.getCachedPageUrl(pageNum, thumbResolution);
        if (cachedUrl) {
          const img = document.createElement('img');
          img.src = cachedUrl;
          img.alt = `Original PDF page ${pageNum}`;
          img.decoding = 'sync';
          frameEl.append(img);
        } else {
          const placeholder = document.createElement('div');
          placeholder.className = 'cell-loading-placeholder';
          placeholder.textContent = `p. ${pageNum}`;
          frameEl.append(placeholder);

          void previewService
            .renderPageThumbnail(pageNum, thumbResolution)
            .then(async (url) => {
              if (token !== this.renderToken || !url || !frameEl.isConnected) {
                return;
              }
              const img = document.createElement('img');
              img.src = url;
              img.alt = `Original PDF page ${pageNum}`;
              img.decoding = 'sync';
              try {
                await img.decode();
              } catch {
                // Fallback to direct append
              }
              if (token !== this.renderToken || !frameEl.isConnected) {
                return;
              }
              frameEl.replaceChildren(img);
            })
            .catch(() => {
              if (token !== this.renderToken || !frameEl.isConnected) {
                return;
              }
              placeholder.textContent = `Page ${pageNum}`;
            });
        }
      }

      const chrome = document.createElement('div');
      chrome.className = 'cell-guide-chrome';

      const badgeRow = document.createElement('div');
      badgeRow.className = 'cell-badge-row';

      const pageBadge = document.createElement('span');
      pageBadge.className = 'cell-page-badge';
      pageBadge.textContent = `p. ${pageNum}`;

      const wMm = ptToMm(spec.visualWidthPt).toFixed(0);
      const hMm = ptToMm(spec.visualHeightPt).toFixed(0);
      const orientBadge = document.createElement('span');
      orientBadge.className = 'cell-orient-badge';
      orientBadge.textContent = orientationShort(spec.orientation);
      orientBadge.title = `${orientationLabel(spec.orientation)} (${wMm} × ${hMm} mm)`;

      badgeRow.append(pageBadge, orientBadge);
      chrome.append(badgeRow);

      cellEl.append(frameEl, chrome);
      fragment.append(cellEl);
    }

    cellsLayer.replaceChildren(fragment);
  }
}
