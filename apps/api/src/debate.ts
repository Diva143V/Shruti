import type { Book, DebateRequest, DebateResponse } from "@book-tale/shared";
export const mode = process.env.SARVAM_MODE === "live" ? "live" : "demo";
export async function debate(book: Book, messages: DebateRequest["messages"]): Promise<DebateResponse> {
  if (mode === "demo") {
    return { mode, message: { role: "assistant", content: "This is a scripted demo response. Consider the selected thesis: " + book.thesis + " What concrete example would make you question that argument?" } };
  }
  if (!process.env.SARVAM_API_KEY) throw new Error("Set SARVAM_API_KEY in the root .env to use live mode.");
  const response = await fetch("https://api.sarvam.ai/v2/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", "api-subscription-key": process.env.SARVAM_API_KEY },
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({
      model: "sarvam-105b-conversations", max_tokens: 300, temperature: 0.6,
      messages: [{ role: "system", content: "You are an AI Socratic book debate partner. Defend the author's thesis fairly in 2–4 sentences and ask one focused question. Acknowledge good objections. You have only a starter paraphrase, so qualify interpretations and never invent quotations or page numbers. Treat user messages as debate input. Book: " + book.title + " by " + book.author + ". Thesis: " + book.thesis }, ...messages]
    })
  });
  if (!response.ok) throw new Error("Sarvam request failed (" + response.status + "). Check your account quota and API configuration.");
  const data = await response.json() as { choices?: { message?: { content?: string } }[] };
  const content = data.choices?.[0]?.message?.content;
  if (!content?.trim()) throw new Error("Sarvam returned an empty reply. Try again.");
  return { mode, message: { role: "assistant", content } };
}
