export interface Book {
  id: string;
  title: string;
  author: string;
  thesis: string;
  reference: string;
}
export interface Message {
  role: "user" | "assistant";
  content: string;
}
export interface DebateRequest { bookId: string; messages: Message[] }
export interface DebateResponse { message: Message; mode: "demo" | "live" }
export interface HealthResponse { status: "ok"; mode: "demo" | "live"; voiceReady: false }
