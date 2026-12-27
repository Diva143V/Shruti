import type {
  GroupMemoryItem,
  GroupMemoryNominateRequest,
  GroupMemoryReviewRequest,
  MemoryMode,
  MemoryReflectionResponse,
  MemoryRetainRequest,
  ReaderMemory,
} from "@book-tale/shared";

export type {
  GroupMemoryItem,
  GroupMemoryNominateRequest,
  GroupMemoryReviewRequest,
  MemoryMode,
  MemoryReflectionResponse,
  MemoryRetainRequest,
  ReaderMemory,
};

export class GroupMemoryError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 404 | 409 | 429 | 502 | 503 = 400
  ) {
    super(message);
    this.name = "GroupMemoryError";
  }
}

export class MemoryOperationIdentityError extends Error {
  constructor() {
    super("Provider does not confirm the requested operation identity.");
    this.name = "MemoryOperationIdentityError";
  }
}

export interface RecalledMemory {
  id?: string;
  documentId?: string;
  text: string;
  metadata?: Record<string, string>;
}

export type RecallResult = string | RecalledMemory;

export function recalledRecord(item: RecallResult): RecalledMemory {
  return typeof item === "string" ? { text: item } : item;
}

export interface MemoryAdapter {
  readonly mode: MemoryMode;
  retain(bankId: string, content: string, metadata?: Record<string, string>): Promise<void>;
  recall(bankId: string, query: string, limit: number, signal?: AbortSignal): Promise<RecallResult[]>;
  reflect(bankId: string, query: string, signal?: AbortSignal): Promise<string>;
  clear(bankId: string): Promise<void>;
  count?(bankId: string): Promise<number>;
  recent?(bankId: string, limit: number): Promise<RecallResult[]>;
  submit?(
    bankId: string,
    content: string,
    metadata: Record<string, string>,
    operationId: string,
    documentId: string
  ): Promise<void>;
  operation?(
    bankId: string,
    operationId: string
  ): Promise<"pending" | "processing" | "completed" | "failed" | "cancelled" | "missing">;
}

export const MAX_RECALLED = 3;
export const MAX_MEMORY_CHARS = 280;
export const MAX_TENSION_ITEMS = 2;
export const MAX_TENSION_CHARS = 200;
export const RECALL_TIMEOUT_MS = 2_500;
export const REFLECT_TIMEOUT_MS = 8_000;

export function combineSignals(timeoutMs: number, external?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!external) return timeout;
  return AbortSignal.any([timeout, external]);
}

export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallback: T
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function logMemoryError(operation: string, error: unknown): void {
  const label = error instanceof Error ? error.name : "UnknownError";
  console.warn(`Memory ${operation} skipped (${label}).`);
}
