import type express from "express";
import multer from "multer";
import { GroupMemoryError, logMemoryError } from "../memory.js";
import { UploadError } from "../uploads.js";

export const apiErrorHandler: express.ErrorRequestHandler = (
  error: Error,
  _req,
  res,
  _next
) => {
  if (res.headersSent || res.destroyed) return;
  if (error instanceof multer.MulterError) {
    res.status(400).json({
      error:
        error.code === "LIMIT_FILE_SIZE"
          ? "This file is too large. Choose a PDF under 20 MB."
          : "Upload one PDF at a time.",
    });
    return;
  }
  if (error instanceof UploadError) {
    res.status(422).json({ error: error.message });
    return;
  }
  if (error instanceof GroupMemoryError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof SyntaxError || "status" in error) {
    const rawStatus = (error as { status?: unknown }).status;
    const status = typeof rawStatus === "number" && rawStatus >= 400 && rawStatus < 500 ? rawStatus : 400;
    res.status(status).json({
      error: status === 413 ? "Request payload is too large." : "Invalid request body.",
    });
    return;
  }
  logMemoryError("request", error);
  res.status(500).json({
    error: "We couldn't complete that request. Please try again.",
    ...(typeof res.locals.requestId === "string" ? { requestId: res.locals.requestId } : {}),
  });
};
