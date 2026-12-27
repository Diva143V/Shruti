import { timingSafeEqual } from "node:crypto";
import { Router } from "express";
import type { AppConfig } from "../config.js";
import type { JournalStore } from "../journalStore.js";
import { logMemoryError } from "../memory.js";
import { metrics } from "../observability/metrics.js";
import { buildOpenApiSpec } from "../openapi.js";

function tokenMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function createHealthRouter(options: {
  config: AppConfig;
  voiceReady: boolean;
  dbReady: boolean;
  authEnabled: boolean;
  journalStore: JournalStore;
  pingDb?: () => Promise<void>;
}) {
  const router = Router();
  const { config, voiceReady, dbReady, authEnabled, journalStore, pingDb } = options;
  const openApiSpec = buildOpenApiSpec();

  router.get("/health", (_req, res) =>
    res.json({
      status: "ok",
      mode: config.sarvamMode,
      memoryMode: config.hindsightMode,
      voiceReady,
      dbReady,
      authEnabled,
    })
  );

  router.get("/health/ready", async (_req, res) => {
    if (!dbReady) {
      res.json({ status: "ok", db: "disabled", mode: config.sarvamMode });
      return;
    }
    try {
      if (pingDb) await pingDb();
      else await journalStore.list("__health_check__");
      res.json({ status: "ok", db: "ok", mode: config.sarvamMode });
    } catch (error) {
      logMemoryError("health-ready", error);
      res.status(503).json({ status: "degraded", db: "error" });
    }
  });

  router.get("/openapi.json", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json(openApiSpec);
  });

  router.get("/metrics", (req, res) => {
    const metricsToken = process.env.METRICS_TOKEN?.trim() || "";
    if (!metricsToken) {
      if (config.isProduction) {
        res.status(404).json({ error: "Metrics endpoint is not configured." });
        return;
      }
    } else {
      const authHeader = req.get("authorization") || "";
      const bearerMatch = /^bearer\s+(.+)$/i.exec(authHeader.trim());
      const bearer = bearerMatch?.[1]?.trim() || "";
      if (!bearer || !tokenMatches(bearer, metricsToken)) {
        res.status(401).json({ error: "Unauthorized." });
        return;
      }
    }
    res.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
    res.send(metrics.toPrometheusText());
  });

  return router;
}
