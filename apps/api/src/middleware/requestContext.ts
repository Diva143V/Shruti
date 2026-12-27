import type express from "express";
import { generateRequestId, logger } from "../observability/logger.js";
import { metrics } from "../observability/metrics.js";

export function createRequestContextMiddleware(): express.RequestHandler {
  return (req, res, next) => {
    const incoming = req.get("x-request-id");
    const requestId =
      incoming && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming) ? incoming : generateRequestId();
    res.locals.requestId = requestId;
    res.setHeader("x-request-id", requestId);

    const startedAt = performance.now();
    res.on("finish", () => {
      const cleanPath = (req.originalUrl || req.path || "").split("?")[0] || "/";
      const lowerPath = cleanPath.toLowerCase();
      if (!lowerPath.startsWith("/api/")) return;
      const durationMs = performance.now() - startedAt;
      const route = req.route?.path ? `${req.baseUrl}${req.route.path}` : "/api/<unmatched>";
      metrics.recordHttpRequest(req.method, route, res.statusCode, durationMs);
      if (lowerPath !== "/api/health" && lowerPath !== "/api/health/ready") {
        logger.debug("http.request", {
          requestId,
          method: req.method,
          route: req.route?.path ? route : cleanPath,
          status: res.statusCode,
          durationMs: Number(durationMs.toFixed(1)),
        });
      }
    });
    next();
  };
}

export async function withRequestSignal<T>(
  res: express.Response,
  work: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) controller.abort();
  };
  res.on("close", onClose);
  if (res.destroyed) controller.abort();
  try {
    return await work(controller.signal);
  } finally {
    res.off("close", onClose);
  }
}

export function rethrowOrSend502(
  error: unknown,
  res: express.Response,
  context: string,
  fallbackMessage: string,
  isGroupMemoryError: (err: unknown) => boolean,
  logError: (ctx: string, err: unknown) => void
): void {
  if (isGroupMemoryError(error)) throw error;
  if (res.destroyed || res.writableEnded || res.headersSent) return;
  logError(context, error);
  res.status(502).json({
    error: error instanceof Error && context === "debate" ? error.message : fallbackMessage,
  });
}
