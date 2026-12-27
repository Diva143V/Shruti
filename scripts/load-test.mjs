// Lightweight zero-dependency Node smoke load benchmark.
// Usage: node scripts/load-test.mjs [baseUrl] [requestsPerEndpoint] [concurrency]

const baseUrl = (process.argv[2] || process.env.LOAD_TEST_URL || "http://127.0.0.1:3001").replace(
  /\/+$/,
  ""
);
const totalPerEndpoint = Number.parseInt(process.argv[3] || "60", 10);
const concurrency = Math.max(1, Number.parseInt(process.argv[4] || "10", 10));

const endpoints = ["/api/health", "/api/catalog", "/api/search?q=dharma&limit=5"];

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function benchEndpoint(path) {
  const url = `${baseUrl}${path}`;
  const latencies = [];
  let errors = 0;
  let nextIndex = 0;
  const started = performance.now();

  const worker = async () => {
    while (true) {
      const current = nextIndex;
      nextIndex += 1;
      if (current >= totalPerEndpoint) return;
      const t0 = performance.now();
      try {
        const res = await fetch(url);
        await res.arrayBuffer();
        if (!res.ok) errors += 1;
      } catch {
        errors += 1;
      }
      latencies.push(performance.now() - t0);
    }
  };

  await Promise.all(Array.from({ length: concurrency }, worker));
  const elapsedSec = Math.max(0.001, (performance.now() - started) / 1000);
  latencies.sort((a, b) => a - b);

  return {
    path,
    requests: totalPerEndpoint,
    errors,
    rps: Number((totalPerEndpoint / elapsedSec).toFixed(1)),
    p50Ms: Number(percentile(latencies, 50).toFixed(1)),
    p95Ms: Number(percentile(latencies, 95).toFixed(1)),
    p99Ms: Number(percentile(latencies, 99).toFixed(1)),
  };
}

const results = [];
for (const path of endpoints) {
  results.push(await benchEndpoint(path));
}

console.log(`Load smoke benchmark against ${baseUrl} (concurrency=${concurrency})`);
console.table(results);

if (results.some((r) => r.errors > 0)) {
  process.exitCode = 1;
}
