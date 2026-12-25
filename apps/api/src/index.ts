import { loadConfig } from "./config.js";
import { createApp } from "./app.js";
import { invalidateGroupDigestCache } from "./debate.js";
import { getMemoryAdapter, logMemoryError } from "./memory.js";
import { openPostgresMemoryStore, createEphemeralMemoryStore } from "./memoryStore.js";
import { createMemoryWorkflow } from "./memoryWorkflow.js";
import { attachVoiceGateway } from "./voiceGateway.js";

const config = loadConfig();
const databaseUrl = process.env.MEMORY_DATABASE_URL?.trim();
if (config.hindsightMode === "live" && !databaseUrl) {
  console.error("Live memory requires MEMORY_DATABASE_URL for durable recovery.");
  process.exit(1);
}
try {
  const store = databaseUrl && config.hindsightMode !== "off"
    ? await openPostgresMemoryStore(databaseUrl) : createEphemeralMemoryStore();
  if (config.hindsightMode === "demo" && !databaseUrl) console.warn("Demo memory is ephemeral. Set MEMORY_DATABASE_URL to enable restart recovery.");
  const workflow = createMemoryWorkflow(store, getMemoryAdapter(config), {
    onGroupApproved: invalidateGroupDigestCache,
  });
  const app = createApp(config, workflow, { voiceReady: true });
  workflow.start();
  const server = app.listen(config.port, config.host, () => console.log(`Book Tale API listening on ${config.host}:${config.port} (${config.sarvamMode})`));
  const voiceGateway = attachVoiceGateway(server, { config, workflow });
  const shutdown = () => {
    server.close(() => {
      void voiceGateway.closeAll().then(() => workflow.stop()).then(() => process.exit(0)).catch(() => process.exit(1));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
} catch (error) {
  logMemoryError("startup", error);
  process.exitCode = 1;
}
