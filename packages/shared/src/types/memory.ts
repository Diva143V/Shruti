import type { Message } from "./voice.js";

export type MemoryMode = "off" | "demo" | "live";

export interface ReaderMemory {
  id?: string;
  bookId?: string;
  bookTitle?: string;
  text: string;
}

export interface MemoryReflectionResponse {
  mode: MemoryMode;
  text: string;
  memoryCount: number;
  generatedAt: string;
}

export interface MemoryRetainRequest {
  bookId: string;
  bookTitle: string;
  thesis: string;
  messages: Message[];
  recapNote?: string;
}

export interface GroupMemoryItem {
  id: string;
  bookId: string;
  distilledArgument: string;
  claimId?: string;
  counterQuestion?: string;
  status: "pending" | "approved" | "rejected";
  processing?: "pending" | "failed" | "blocked";
  createdAt: string;
}

export interface GroupMemoryNominateRequest {
  inviteCode: string;
  bookId: string;
  distilledArgument: string;
  claimId?: string;
  counterQuestion?: string;
}

export interface GroupMemoryReviewRequest {
  inviteCode: string;
  itemId: string;
  decision: "approved" | "rejected";
}
