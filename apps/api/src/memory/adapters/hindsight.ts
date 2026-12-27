import type { AppConfig } from "../../config.js";
import { sha256Hex } from "../bankIds.js";
import {
  MemoryOperationIdentityError,
  RECALL_TIMEOUT_MS,
  REFLECT_TIMEOUT_MS,
  combineSignals,
  type MemoryAdapter,
  type RecallResult,
} from "../errors.js";
import { createInMemoryAdapter } from "./inMemory.js";
import { createNoopAdapter } from "./noop.js";

function extractRecallTexts(payload: unknown): RecallResult[] {
  if (!payload || typeof payload !== "object") return [];
  const obj = payload as Record<string, unknown>;
  const candidates = Array.isArray(obj.results)
    ? obj.results
    : Array.isArray(obj.memories)
      ? obj.memories
      : Array.isArray(obj.items)
        ? obj.items
        : [];
  const texts: RecallResult[] = [];
  for (const item of candidates) {
    if (typeof item === "string" && item.trim()) {
      texts.push(item.trim());
    } else if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      const value = rec.text ?? rec.content ?? rec.memory;
      if (typeof value === "string" && value.trim()) {
        const metadata =
          rec.metadata && typeof rec.metadata === "object"
            ? Object.fromEntries(
                Object.entries(rec.metadata).filter(
                  (entry): entry is [string, string] => typeof entry[1] === "string"
                )
              )
            : undefined;
        texts.push({
          text: value.trim(),
          ...(typeof rec.id === "string" ? { id: rec.id } : {}),
          ...(typeof rec.document_id === "string" && rec.document_id.trim()
            ? { documentId: rec.document_id.trim() }
            : {}),
          ...(metadata ? { metadata } : {}),
        });
      }
    }
  }
  return texts;
}

export interface HindsightAdapterOptions {
  baseUrl: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
}

export function createHindsightAdapter(options: HindsightAdapterOptions): MemoryAdapter {
  const baseUrl = options.baseUrl.replace(/\/+$/, "");
  const apiKey = options.apiKey?.trim() || "";
  const fetchImpl = options.fetchImpl ?? fetch;

  const headers = (): Record<string, string> => {
    const out: Record<string, string> = { "Content-Type": "application/json" };
    if (apiKey) out.Authorization = `Bearer ${apiKey}`;
    return out;
  };

  return {
    mode: "live",
    async submit(bankId, content, metadata, operationId, documentId) {
      const response = await fetchImpl(
        `${baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}/memories`,
        {
          method: "POST",
          headers: headers(),
          signal: AbortSignal.timeout(REFLECT_TIMEOUT_MS),
          body: JSON.stringify({
            async: true,
            operation_id: operationId,
            items: [{ content, metadata, document_id: documentId }],
          }),
        }
      );
      if (!response.ok) throw new Error("Hindsight submission failed");
      const result = (await response.json()) as { operation_id?: string };
      if (result.operation_id !== operationId) throw new MemoryOperationIdentityError();
    },
    async operation(bankId, operationId) {
      const response = await fetchImpl(
        `${baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}/operations/${encodeURIComponent(operationId)}`,
        {
          headers: headers(),
          signal: AbortSignal.timeout(REFLECT_TIMEOUT_MS),
        }
      );
      if (response.status === 404) return "missing";
      if (!response.ok) throw new Error("Hindsight operation lookup failed");
      const result = (await response.json()) as { status?: string };
      const status = result.status;
      if (
        status === "pending" ||
        status === "processing" ||
        status === "completed" ||
        status === "failed" ||
        status === "cancelled"
      ) {
        return status;
      }
      throw new Error("Unknown Hindsight operation status");
    },
    async retain(bankId, content, metadata) {
      const response = await fetchImpl(
        `${baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}/memories`,
        {
          method: "POST",
          headers: headers(),
          signal: AbortSignal.timeout(REFLECT_TIMEOUT_MS),
          body: JSON.stringify({
            async: false,
            items: [{ content, metadata }],
          }),
        }
      );
      if (!response.ok) {
        throw new Error(`Hindsight retain failed (${response.status})`);
      }
    },
    async recall(bankId, query, limit, signal) {
      const response = await fetchImpl(
        `${baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}/memories/recall`,
        {
          method: "POST",
          headers: headers(),
          signal: combineSignals(RECALL_TIMEOUT_MS, signal),
          body: JSON.stringify({
            query,
            max_tokens: Math.max(256, Math.min(2048, limit * 160)),
          }),
        }
      );
      if (!response.ok) {
        throw new Error(`Hindsight recall failed (${response.status})`);
      }
      const data = await response.json();
      return extractRecallTexts(data).slice(0, limit);
    },
    async reflect(bankId, query, signal) {
      const response = await fetchImpl(
        `${baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}/reflect`,
        {
          method: "POST",
          headers: headers(),
          signal: combineSignals(REFLECT_TIMEOUT_MS, signal),
          body: JSON.stringify({ query }),
        }
      );
      if (!response.ok) {
        throw new Error(`Hindsight reflect failed (${response.status})`);
      }
      const data = (await response.json()) as Record<string, unknown>;
      const text = data.text ?? data.reflection ?? data.answer;
      return typeof text === "string" ? text.trim() : "";
    },
    async clear(bankId) {
      const response = await fetchImpl(
        `${baseUrl}/v1/default/banks/${encodeURIComponent(bankId)}/memories`,
        {
          method: "DELETE",
          headers: headers(),
          signal: AbortSignal.timeout(REFLECT_TIMEOUT_MS),
        }
      );
      if (response.status === 404) return;
      if (!response.ok) {
        throw new Error(`Hindsight clear failed (${response.status})`);
      }
    },
  };
}

let cachedAdapter: { key: string; adapter: MemoryAdapter } | undefined;

export function getMemoryAdapter(
  config: Pick<AppConfig, "hindsightMode" | "hindsightApiUrl" | "hindsightApiKey">
): MemoryAdapter {
  const key = `${config.hindsightMode}:${config.hindsightApiUrl}:${sha256Hex(config.hindsightApiKey ?? "")}`;
  if (cachedAdapter?.key === key) {
    return cachedAdapter.adapter;
  }
  const adapter =
    config.hindsightMode === "live"
      ? createHindsightAdapter({
          baseUrl: config.hindsightApiUrl,
          apiKey: config.hindsightApiKey,
        })
      : config.hindsightMode === "demo"
        ? createInMemoryAdapter()
        : createNoopAdapter();
  cachedAdapter = { key, adapter };
  return adapter;
}
