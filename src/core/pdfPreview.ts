import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

const MAX_CACHE_ENTRIES = 48;
const DEFAULT_THUMB_MAX_PX = 640;

interface CacheEntry {
  key: string;
  objectUrl: string;
}

export class PdfPreviewService {
  private docProxy: pdfjsLib.PDFDocumentProxy | null = null;
  private loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
  private cache = new Map<string, CacheEntry>();
  private inFlight = new Map<string, Promise<string | null>>();
  private activeRenderTasks = new Set<pdfjsLib.RenderTask>();
  private docGeneration = 0;

  public async loadDocument(bytes: Uint8Array): Promise<number> {
    await this.dispose();
    const gen = ++this.docGeneration;

    const baseHref = window.location.href;
    const loadingTask = pdfjsLib.getDocument({
      // Slice so PDF.js worker transfer never detaches the caller's Uint8Array.
      data: bytes.slice(),
      cMapUrl: new URL('pdfjs/cmaps/', baseHref).href,
      cMapPacked: true,
      standardFontDataUrl: new URL('pdfjs/standard_fonts/', baseHref).href,
      iccUrl: new URL('pdfjs/iccs/', baseHref).href,
      wasmUrl: new URL('pdfjs/wasm/', baseHref).href,
      verbosity: pdfjsLib.VerbosityLevel.ERRORS,
    });

    this.loadingTask = loadingTask;
    try {
      const doc = await loadingTask.promise;
      if (gen !== this.docGeneration) {
        await doc.cleanup();
        await loadingTask.destroy();
        return 0;
      }
      this.docProxy = doc;
      return doc.numPages;
    } catch (error) {
      if (gen === this.docGeneration) {
        this.loadingTask = null;
      }
      throw error;
    }
  }

  public cancelPendingRenders(): void {
    for (const task of this.activeRenderTasks) {
      try {
        task.cancel();
      } catch {
        // Ignore cancellation errors for already finished tasks.
      }
    }
    this.activeRenderTasks.clear();
  }

  public getCachedPageUrl(
    pageNumber: number,
    maxDimensionPx = DEFAULT_THUMB_MAX_PX
  ): string | null {
    const key = `${this.docGeneration}:${pageNumber}:${maxDimensionPx}`;
    const entry = this.cache.get(key);
    if (!entry) return null;
    // Refresh LRU order.
    this.cache.delete(key);
    this.cache.set(key, entry);
    return entry.objectUrl;
  }

  public async renderPageThumbnail(
    pageNumber: number,
    maxDimensionPx = DEFAULT_THUMB_MAX_PX
  ): Promise<string | null> {
    if (!this.docProxy) return null;

    const gen = this.docGeneration;
    const key = `${gen}:${pageNumber}:${maxDimensionPx}`;

    const cached = this.getCachedPageUrl(pageNumber, maxDimensionPx);
    if (cached) {
      return cached;
    }

    const existing = this.inFlight.get(key);
    if (existing) {
      return existing;
    }

    const promise = (async (): Promise<string | null> => {
      if (!this.docProxy || gen !== this.docGeneration) {
        return null;
      }

      let page: pdfjsLib.PDFPageProxy | null = null;
      try {
        page = await this.docProxy.getPage(pageNumber);
        if (gen !== this.docGeneration) return null;

        const baseViewport = page.getViewport({ scale: 1 });
        const maxSide = Math.max(baseViewport.width, baseViewport.height, 1);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const scale = Math.min(4, Math.max(0.15, (maxDimensionPx * dpr) / maxSide));
        const viewport = page.getViewport({ scale });

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));

        const renderTask = page.render({
          canvas,
          viewport,
          annotationMode: pdfjsLib.AnnotationMode.DISABLE,
          background: 'rgb(255,255,255)',
        });

        this.activeRenderTasks.add(renderTask);
        try {
          await renderTask.promise;
        } finally {
          this.activeRenderTasks.delete(renderTask);
        }

        if (gen !== this.docGeneration) {
          canvas.width = 0;
          canvas.height = 0;
          return null;
        }

        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/webp', 0.9)
        ).then((webp) =>
          webp ??
          new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
        );

        canvas.width = 0;
        canvas.height = 0;

        if (!blob || gen !== this.docGeneration) {
          return null;
        }

        const objectUrl = URL.createObjectURL(blob);
        this.putCache(key, objectUrl);
        return objectUrl;
      } catch (error) {
        if (
          error instanceof pdfjsLib.RenderingCancelledException ||
          (error instanceof Error && error.name === 'RenderingCancelledException')
        ) {
          return null;
        }
        throw error;
      } finally {
        try {
          page?.cleanup();
        } catch {
          // Ignore cleanup errors.
        }
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, promise);
    return promise;
  }

  private putCache(key: string, objectUrl: string): void {
    if (this.cache.has(key)) {
      const prev = this.cache.get(key)!;
      URL.revokeObjectURL(prev.objectUrl);
      this.cache.delete(key);
    }
    this.cache.set(key, { key, objectUrl });

    while (this.cache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (!oldestKey) break;
      const oldest = this.cache.get(oldestKey);
      this.cache.delete(oldestKey);
      if (oldest) {
        URL.revokeObjectURL(oldest.objectUrl);
      }
    }
  }

  public clearCache(): void {
    for (const entry of this.cache.values()) {
      URL.revokeObjectURL(entry.objectUrl);
    }
    this.cache.clear();
  }

  public async dispose(): Promise<void> {
    this.docGeneration++;
    this.cancelPendingRenders();
    this.inFlight.clear();
    this.clearCache();

    if (this.docProxy) {
      try {
        await this.docProxy.cleanup();
      } catch {
        // Ignore cleanup errors.
      }
      this.docProxy = null;
    }

    if (this.loadingTask) {
      try {
        await this.loadingTask.destroy();
      } catch {
        // Ignore destroy errors.
      }
      this.loadingTask = null;
    }
  }
}
