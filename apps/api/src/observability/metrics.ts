const LATENCY_BUCKETS_MS = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];
const MAX_ROUTE_SERIES = 250;

function sanitizeLabel(value: string): string {
  return value.replaceAll("\\", "\\\\").replaceAll("\n", " ").replaceAll('"', '\\"');
}

function normalizeRouteLabel(rawPath: string): string {
  return rawPath
    .split("?")[0]
    .replace(/\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi, "/:id")
    .replace(/\/[a-f0-9]{24,}/gi, "/:id")
    .slice(0, 100);
}

interface HttpCountEntry {
  method: string;
  route: string;
  statusClass: string;
  count: number;
}

interface HistogramState {
  method: string;
  route: string;
  buckets: number[];
  sumMs: number;
  count: number;
}

export interface MetricsCollector {
  recordHttpRequest(method: string, route: string, status: number, durationMs: number): void;
  setActiveWsConnections(count: number): void;
  incVoiceTurn(outcome: "completed" | "interrupted" | "error"): void;
  recordCacheAccess(cacheName: string, hit: boolean): void;
  snapshot(): {
    httpTotal: number;
    activeWs: number;
    voiceTurns: Record<"completed" | "interrupted" | "error", number>;
    cacheStats: Record<string, { hits: number; misses: number }>;
  };
  toPrometheusText(): string;
}

export function createMetricsCollector(): MetricsCollector {
  const httpCounts = new Map<string, HttpCountEntry>();
  const httpDuration = new Map<string, HistogramState>();
  const cacheStats = new Map<string, { hits: number; misses: number }>();
  const voiceTurns: Record<"completed" | "interrupted" | "error", number> = {
    completed: 0,
    interrupted: 0,
    error: 0,
  };
  let activeWs = 0;
  let httpTotal = 0;
  const startedAtSec = Math.floor(Date.now() / 1000);

  return {
    recordHttpRequest(method, route, status, durationMs) {
      const m = method.toUpperCase();
      let r = normalizeRouteLabel(route);
      let histKey = JSON.stringify([m, r]);
      if (!httpDuration.has(histKey) && httpDuration.size >= MAX_ROUTE_SERIES) {
        r = "/api/<other>";
        histKey = JSON.stringify([m, r]);
      }

      const statusClass = `${Math.floor(status / 100)}xx`;
      const countKey = JSON.stringify([m, r, statusClass]);
      const existingCount = httpCounts.get(countKey);
      if (existingCount) {
        existingCount.count += 1;
      } else {
        httpCounts.set(countKey, { method: m, route: r, statusClass, count: 1 });
      }
      httpTotal += 1;

      let hist = httpDuration.get(histKey);
      if (!hist) {
        hist = { method: m, route: r, buckets: LATENCY_BUCKETS_MS.map(() => 0), sumMs: 0, count: 0 };
        httpDuration.set(histKey, hist);
      }
      hist.count += 1;
      hist.sumMs += Math.max(0, durationMs);
      for (let i = 0; i < LATENCY_BUCKETS_MS.length; i += 1) {
        if (durationMs <= LATENCY_BUCKETS_MS[i]) hist.buckets[i] += 1;
      }
    },
    setActiveWsConnections(count) {
      activeWs = Math.max(0, count);
    },
    incVoiceTurn(outcome) {
      voiceTurns[outcome] += 1;
    },
    recordCacheAccess(cacheName, hit) {
      const entry = cacheStats.get(cacheName) ?? { hits: 0, misses: 0 };
      if (hit) entry.hits += 1;
      else entry.misses += 1;
      cacheStats.set(cacheName, entry);
    },
    snapshot() {
      return {
        httpTotal,
        activeWs,
        voiceTurns: { ...voiceTurns },
        cacheStats: Object.fromEntries(cacheStats.entries()),
      };
    },
    toPrometheusText() {
      const lines: string[] = [
        "# HELP shruti_process_start_time_seconds Start time of the API process.",
        "# TYPE shruti_process_start_time_seconds gauge",
        `shruti_process_start_time_seconds ${startedAtSec}`,
        "# HELP shruti_active_ws_connections Current active voice WebSocket sessions.",
        "# TYPE shruti_active_ws_connections gauge",
        `shruti_active_ws_connections ${activeWs}`,
        "# HELP shruti_http_requests_total Total HTTP requests processed.",
        "# TYPE shruti_http_requests_total counter",
      ];
      for (const entry of httpCounts.values()) {
        lines.push(
          `shruti_http_requests_total{method="${sanitizeLabel(entry.method)}",route="${sanitizeLabel(entry.route)}",status="${sanitizeLabel(entry.statusClass)}"} ${entry.count}`
        );
      }

      lines.push(
        "# HELP shruti_http_request_duration_ms HTTP request latency histogram in milliseconds.",
        "# TYPE shruti_http_request_duration_ms histogram"
      );
      for (const hist of httpDuration.values()) {
        const labels = `method="${sanitizeLabel(hist.method)}",route="${sanitizeLabel(hist.route)}"`;
        for (let i = 0; i < LATENCY_BUCKETS_MS.length; i += 1) {
          lines.push(
            `shruti_http_request_duration_ms_bucket{${labels},le="${LATENCY_BUCKETS_MS[i]}"} ${hist.buckets[i]}`
          );
        }
        lines.push(`shruti_http_request_duration_ms_bucket{${labels},le="+Inf"} ${hist.count}`);
        lines.push(`shruti_http_request_duration_ms_sum{${labels}} ${hist.sumMs.toFixed(2)}`);
        lines.push(`shruti_http_request_duration_ms_count{${labels}} ${hist.count}`);
      }

      lines.push(
        "# HELP shruti_voice_turns_total Total voice turns by outcome.",
        "# TYPE shruti_voice_turns_total counter"
      );
      for (const [outcome, count] of Object.entries(voiceTurns)) {
        lines.push(`shruti_voice_turns_total{outcome="${outcome}"} ${count}`);
      }

      lines.push(
        "# HELP shruti_cache_requests_total Cache lookups by name and result.",
        "# TYPE shruti_cache_requests_total counter"
      );
      for (const [name, stat] of cacheStats) {
        lines.push(`shruti_cache_requests_total{cache="${sanitizeLabel(name)}",result="hit"} ${stat.hits}`);
        lines.push(`shruti_cache_requests_total{cache="${sanitizeLabel(name)}",result="miss"} ${stat.misses}`);
      }

      const mem = process.memoryUsage();
      lines.push(
        "# HELP shruti_process_resident_memory_bytes Resident memory size in bytes.",
        "# TYPE shruti_process_resident_memory_bytes gauge",
        `shruti_process_resident_memory_bytes ${mem.rss}`,
        "# HELP shruti_process_heap_used_bytes V8 heap used bytes.",
        "# TYPE shruti_process_heap_used_bytes gauge",
        `shruti_process_heap_used_bytes ${mem.heapUsed}`
      );
      return `${lines.join("\n")}\n`;
    },
  };
}

export const metrics = createMetricsCollector();
