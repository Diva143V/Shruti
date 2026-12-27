import assert from "node:assert/strict";
import test from "node:test";
import { createMetricsCollector } from "./metrics.js";

test("metrics collector normalizes UUID paths and formats Prometheus exposition text", () => {
  const collector = createMetricsCollector();
  collector.recordHttpRequest(
    "get",
    "/api/books/123e4567-e89b-12d3-a456-426614174000/pages",
    200,
    42.5
  );
  collector.recordHttpRequest("post", "/api/debate", 502, 1200);
  collector.setActiveWsConnections(3);
  collector.incVoiceTurn("completed");
  collector.incVoiceTurn("interrupted");
  collector.recordCacheAccess("voice_preview", true);
  collector.recordCacheAccess("voice_preview", false);

  const snap = collector.snapshot();
  assert.equal(snap.httpTotal, 2);
  assert.equal(snap.activeWs, 3);
  assert.equal(snap.voiceTurns.completed, 1);
  assert.equal(snap.voiceTurns.interrupted, 1);
  assert.deepEqual(snap.cacheStats.voice_preview, { hits: 1, misses: 1 });

  const prom = collector.toPrometheusText();
  assert.match(prom, /shruti_active_ws_connections 3/);
  assert.match(prom, /route="\/api\/books\/:id\/pages"/);
  assert.match(prom, /shruti_http_request_duration_ms_bucket/);
  assert.match(prom, /shruti_voice_turns_total\{outcome="completed"\} 1/);
  assert.match(prom, /shruti_cache_requests_total\{cache="voice_preview",result="hit"\} 1/);
});

test("metrics collector handles pipe characters safely and bounds distinct route series", () => {
  const collector = createMetricsCollector();
  collector.recordHttpRequest("get", "/api/a|b", 200, 12);
  for (let i = 0; i < 300; i += 1) {
    collector.recordHttpRequest("get", `/api/scan/${i}`, 404, 1);
  }
  const prom = collector.toPrometheusText();
  assert.match(prom, /route="\/api\/a\|b",status="2xx"\} 1/);
  assert.match(prom, /route="\/api\/<other>",status="4xx"/);
  assert.equal(collector.snapshot().httpTotal, 301);
});
