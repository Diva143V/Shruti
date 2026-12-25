export interface Book {
  id: string;
  title: string;
  author: string;
  thesis: string;
  reference: string;
  genre: string;
  source: "sample" | "upload";
  coverIndex?: number;
  pageCount?: number;
  createdAt?: string;
}
export interface Message { role: "user" | "assistant"; content: string }
export interface SourcePassage { page: number; text: string }
export interface DebateRequest { bookId: string; messages: Message[] }
export interface DebateResponse { message: Message; mode: "demo" | "live"; sources: SourcePassage[] }
export interface HealthResponse { status: "ok"; mode: "demo" | "live"; voiceReady: false }

