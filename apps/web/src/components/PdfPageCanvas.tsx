import { useEffect, useRef, useState } from "react";
import { LoaderCircle } from "lucide-react";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const docCache = new Map<string, Promise<PDFDocumentProxy>>();

function loadPdfDocument(pdfUrl: string): Promise<PDFDocumentProxy> {
  const existing = docCache.get(pdfUrl);
  if (existing) {
    docCache.delete(pdfUrl);
    docCache.set(pdfUrl, existing);
    return existing;
  }
  const task = pdfjsLib.getDocument({
    url: pdfUrl,
    withCredentials: true,
    rangeChunkSize: 65536 * 2,
  });
  const promise = task.promise.catch((err) => {
    docCache.delete(pdfUrl);
    throw err;
  });
  if (docCache.size >= 4) {
    const oldestKey = docCache.keys().next().value;
    if (oldestKey !== undefined) {
      const oldestPromise = docCache.get(oldestKey);
      docCache.delete(oldestKey);
      void oldestPromise?.then((doc) => doc.destroy()).catch(() => {});
    }
  }
  docCache.set(pdfUrl, promise);
  return promise;
}

export function PdfPageCanvas({
  bookId,
  pageNumber,
  onNumPages,
  onError,
}: {
  bookId: string;
  pageNumber: number;
  onNumPages?: (numPages: number) => void;
  onError?: (message: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const [rendering, setRendering] = useState(true);
  const [containerWidth, setContainerWidth] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const nextWidth = Math.max(240, Math.floor(el.clientWidth));
      setContainerWidth((prev) => (Math.abs(prev - nextWidth) >= 8 ? nextWidth : prev));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let activePage: { cleanup: () => void } | null = null;
    setRendering(true);

    const pdfUrl = `/api/books/${encodeURIComponent(bookId)}/pdf`;

    void loadPdfDocument(pdfUrl)
      .then(async (pdfDoc) => {
        if (cancelled) return;
        onNumPages?.(pdfDoc.numPages);
        const safePage = Math.max(1, Math.min(pageNumber, pdfDoc.numPages));
        const pdfPage = await pdfDoc.getPage(safePage);
        if (cancelled) {
          pdfPage.cleanup();
          return;
        }
        activePage = pdfPage;

        const canvas = canvasRef.current;
        if (!canvas) return;
        const baseViewport = pdfPage.getViewport({ scale: 1 });
        const targetCssWidth = Math.min(containerWidth || baseViewport.width, 900);
        const scale = targetCssWidth / baseViewport.width;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = pdfPage.getViewport({ scale: scale * dpr });

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${Math.floor(targetCssWidth)}px`;
        canvas.style.height = `${Math.floor(baseViewport.height * scale)}px`;

        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            // ignore cancellation race
          }
        }

        const context = canvas.getContext("2d");
        if (!context) return;
        const renderTask = pdfPage.render({
          canvas,
          canvasContext: context,
          viewport,
        });
        renderTaskRef.current = renderTask;
        await renderTask.promise;
        if (!cancelled) setRendering(false);
      })
      .catch((err) => {
        if (cancelled) return;
        const name = err instanceof Error ? err.name : "";
        if (name === "RenderingCancelledException") return;
        setRendering(false);
        onError?.("Original PDF view unavailable — switched to clean text.");
      });

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
        renderTaskRef.current = null;
      }
      activePage?.cleanup();
      activePage = null;
    };
  }, [bookId, pageNumber, containerWidth, onNumPages, onError]);

  return (
    <div ref={containerRef} className="pdf-canvas-wrap" aria-busy={rendering}>
      {rendering && (
        <div className="pdf-canvas-loading" role="status">
          <LoaderCircle size={20} className="story-loading-icon" />
          <span>Rendering page {pageNumber}…</span>
        </div>
      )}
      <canvas
        ref={canvasRef}
        className={`pdf-page-canvas${rendering ? " rendering" : ""}`}
        aria-label={`PDF page ${pageNumber}`}
      />
    </div>
  );
}
