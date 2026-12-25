import type {
  DigestRequest,
  DigestResponse,
  GroupMemoryItem,
  GroupMemoryNominateRequest,
  GroupMemoryReviewRequest,
  JournalEntry,
  MemoryReflectionResponse,
  MemoryRetainRequest,
  RecapRequest,
  RecapResponse,
} from "@book-tale/shared";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  let data: Record<string, unknown> = {};
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    // Non-JSON error body
  }
  if (!response.ok) {
    const msg =
      typeof data.error === "string" && data.error
        ? data.error
        : "Something went wrong. Please try again.";
    throw new ApiError(msg, response.status);
  }
  return data as T;
}

const GROUP_CODE_KEY = "book-tale.group-code.v1";
const USE_MEMORY_KEY = "book-tale.use-memory.v1";

export function readStoredGroupCode(): string {
  try {
    return window.localStorage.getItem(GROUP_CODE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function writeStoredGroupCode(code: string): void {
  try {
    const trimmed = code.trim();
    if (trimmed) window.localStorage.setItem(GROUP_CODE_KEY, trimmed);
    else window.localStorage.removeItem(GROUP_CODE_KEY);
  } catch {
    // ignore quota errors
  }
}

export function readStoredUseMemory(): boolean {
  try {
    const raw = window.localStorage.getItem(USE_MEMORY_KEY);
    return raw === null ? true : raw === "1";
  } catch {
    return true;
  }
}

export function writeStoredUseMemory(enabled: boolean): void {
  try {
    window.localStorage.setItem(USE_MEMORY_KEY, enabled ? "1" : "0");
  } catch {
    // ignore
  }
}

export function postDigest(payload: DigestRequest, signal?: AbortSignal) {
  return request<DigestResponse>("/api/digest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
}

export function postRecap(payload: RecapRequest, signal?: AbortSignal) {
  return request<RecapResponse>("/api/recap", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
}

export function retainMemory(payload: MemoryRetainRequest, idempotencyKey: string) {
  return request<{ accepted?: boolean; saved: boolean; queued?: boolean; reason?: string }>(
    "/api/memory/retain",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(payload),
    }
  );
}

export function reflectMemory(signal?: AbortSignal) {
  return request<MemoryReflectionResponse>("/api/memory/reflect", { signal });
}

export function clearMemory() {
  return request<{ cleared: boolean }>("/api/memory", { method: "DELETE" });
}

export function nominateGroupMemory(payload: GroupMemoryNominateRequest) {
  return request<GroupMemoryItem>("/api/groups/nominate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function getGroupQueue(bookId: string, groupCode: string, signal?: AbortSignal) {
  return request<{ items: GroupMemoryItem[] }>(
    `/api/groups/${encodeURIComponent(bookId)}/queue`,
    {
      headers: { "X-Group-Code": groupCode },
      signal,
    }
  );
}

export function reviewGroupMemory(bookId: string, payload: GroupMemoryReviewRequest) {
  return request<GroupMemoryItem>(`/api/groups/${encodeURIComponent(bookId)}/review`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function getJournalRemote() {
  return request<{ entries: JournalEntry[]; persistent: boolean }>("/api/journal");
}

export function saveJournalRemote(entry: JournalEntry) {
  return request<JournalEntry>("/api/journal", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(entry),
  });
}

export function updateJournalNoteRemote(id: string, recapNote: string) {
  return request<JournalEntry>(`/api/journal/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recapNote: recapNote.trim() || undefined }),
  });
}

export function deleteJournalRemote(id: string) {
  return request<{ deleted: true; id: string }>(`/api/journal/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
