import express from "express";
import { z } from "zod";
import { fileURLToPath } from "node:url";
import { books } from "./books.js";
import { debate, mode } from "./debate.js";
const app = express();
app.use(express.json({ limit: "64kb" }));
app.get("/api/health", (_req, res) => res.json({ status: "ok", mode, voiceReady: false }));
app.get("/api/books", (_req, res) => res.json(books));
const requestSchema = z.object({
  bookId: z.string(),
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().trim().min(1).max(4000) })).min(1).max(24)
}).refine(value => value.messages.every((message, index) => message.role === (index % 2 === 0 ? "user" : "assistant")) && value.messages.at(-1)?.role === "user");
app.post("/api/debate", async (req, res) => {
  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Provide a book and alternating conversation ending with a user message (maximum 24 messages)." }); return; }
  const book = books.find(item => item.id === parsed.data.bookId);
  if (!book) { res.status(404).json({ error: "Book not found." }); return; }
  try { res.json(await debate(book, parsed.data.messages)); }
  catch (error) { res.status(502).json({ error: error instanceof Error ? error.message : "Unable to generate reply." }); }
});
app.use(express.static(fileURLToPath(new URL("../../web/dist", import.meta.url))));
app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.status(400).json({ error: "Invalid request body." });
});
app.listen(Number(process.env.PORT || 3001), "127.0.0.1", () => console.log("Book Tale API running at http://localhost:" + (process.env.PORT || 3001) + " (" + mode + ")"));
