import type express from "express";
import helmet from "helmet";
import type { AppConfig } from "../config.js";

export const CSP_DIRECTIVES = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
  fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
  imgSrc: ["'self'", "data:", "blob:"],
  mediaSrc: ["'self'", "data:", "blob:"],
  workerSrc: ["'self'", "blob:"],
  connectSrc: ["'self'", "wss:", "ws:", "https://api.sarvam.ai"],
  frameAncestors: ["'self'"],
  baseUri: ["'self'"],
  objectSrc: ["'none'"],
} as const;

export function buildCspHeader(): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "worker-src 'self' blob:",
    "connect-src 'self' wss: ws: https://api.sarvam.ai",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "object-src 'none'",
  ].join("; ");
}

export function parseAllowedOrigins(raw = process.env.ALLOWED_ORIGINS): Set<string> {
  if (!raw?.trim()) return new Set();
  return new Set(
    raw
      .split(",")
      .map((item) => item.trim().replace(/\/+$/, "").toLowerCase())
      .filter(Boolean)
  );
}

const UNSAFE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function createSecurityMiddleware(
  config: AppConfig,
  allowedOrigins = parseAllowedOrigins()
): express.RequestHandler {
  const normalizedAllowed = new Set(
    [...allowedOrigins].map((item) => item.trim().replace(/\/+$/, "").toLowerCase())
  );

  const helmetBase = helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: [...CSP_DIRECTIVES.defaultSrc],
        scriptSrc: [...CSP_DIRECTIVES.scriptSrc],
        styleSrc: [...CSP_DIRECTIVES.styleSrc],
        fontSrc: [...CSP_DIRECTIVES.fontSrc],
        imgSrc: [...CSP_DIRECTIVES.imgSrc],
        mediaSrc: [...CSP_DIRECTIVES.mediaSrc],
        workerSrc: [...CSP_DIRECTIVES.workerSrc],
        connectSrc: [...CSP_DIRECTIVES.connectSrc],
        frameAncestors: [...CSP_DIRECTIVES.frameAncestors],
        baseUri: [...CSP_DIRECTIVES.baseUri],
        objectSrc: [...CSP_DIRECTIVES.objectSrc],
      },
    },
    frameguard: { action: "sameorigin" },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "same-origin" },
    hsts: false,
  });

  const helmetHsts = helmet.hsts({
    maxAge: 31_536_000,
    includeSubDomains: true,
  });

  const applyCorsAndCsrf: express.RequestHandler = (req, res, next) => {
    const origin =
      typeof req.headers.origin === "string" ? req.headers.origin.replace(/\/+$/, "") : "";
    const originLower = origin.toLowerCase();
    const host = req.get("host");
    const hostLower = host?.toLowerCase();
    const sameOrigin = Boolean(
      originLower && hostLower && originLower === `${req.protocol.toLowerCase()}://${hostLower}`
    );
    const allowListed = Boolean(originLower && normalizedAllowed.has(originLower));

    const pathLower = req.path.toLowerCase();
    const isApiPath = pathLower.startsWith("/api/");

    if (origin && allowListed) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, Idempotency-Key, X-Group-Code, X-Request-Id"
      );
      res.setHeader("Access-Control-Expose-Headers", "X-Request-Id");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
      if (req.method === "OPTIONS") {
        res.status(204).end();
        return;
      }
    } else if (isApiPath && req.method === "OPTIONS" && origin && !sameOrigin) {
      res.status(403).json({ error: "Cross-origin request rejected." });
      return;
    }

    // CSRF origin verification for state-changing API requests when browser sends Origin.
    if (isApiPath && UNSAFE_METHODS.has(req.method) && origin) {
      if (!sameOrigin && !allowListed) {
        res.status(403).json({ error: "Cross-origin request rejected." });
        return;
      }
    }

    next();
  };

  return (req, res, next) => {
    helmetBase(req, res, (err) => {
      if (err) {
        next(err);
        return;
      }
      if (config.isProduction || req.secure) {
        helmetHsts(req, res, () => {
          applyCorsAndCsrf(req, res, next);
        });
        return;
      }
      applyCorsAndCsrf(req, res, next);
    });
  };
}
