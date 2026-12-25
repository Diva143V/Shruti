import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Book, Message, HealthResponse, DebateResponse } from "@book-tale/shared";
import "./style.css";
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data as T;
}
function App() {
  const [books, setBooks] = useState<Book[]>([]);
  const [selected, setSelected] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [health, setHealth] = useState<HealthResponse>();
  useEffect(() => { Promise.all([request<Book[]>("/api/books"), request<HealthResponse>("/api/health")]).then(([items, status]) => { setBooks(items); setSelected(items[0]?.id || ""); setHealth(status); }).catch(error => setError(error.message)); }, []);
  const book = books.find(item => item.id === selected);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.trim() || busy || !book) return;
    const next: Message[] = [...messages, { role: "user", content: draft.trim() }];
    setBusy(true); setError("");
    try {
      const result = await request<DebateResponse>("/api/debate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bookId: book.id, messages: next }) });
      setMessages([...next, result.message]); setDraft("");
    } catch (error) { setError(error instanceof Error ? error.message : "Please try again."); }
    finally { setBusy(false); }
  }
  return <><header><a href="/">Book Tale<span> A conversation beyond the page</span></a><span>{health ? health.mode === "demo" ? "Demo mode · no credits used" : "Live Sarvam" : "Connecting…"}</span></header>
    <main><section className="intro"><h1>Good books deserve<br/>a good argument.</h1><p>Choose a book. Challenge its central idea. See where the conversation takes you.</p></section>
    <div className="workspace"><aside><h2>Your bookshelf</h2>{books.map(item => <button className={"book " + (selected === item.id ? "selected" : "")} key={item.id} disabled={busy} onClick={() => { setSelected(item.id); setMessages([]); setDraft(""); setError(""); }}><strong>{item.title}</strong><span>{item.author}</span></button>)}<p className="note">Text debate is ready to explore. Voice conversations are planned for the hackathon build.</p></aside>
    <section className="debate" aria-label="Book debate">{book && <><div className="thesis"><span>The idea on the table</span><h2>{book.title}</h2><p>{book.thesis}</p><small>{book.reference}</small></div>
    <div className="conversation" aria-live="polite">{messages.length === 0 ? <div className="empty"><h3>Where do you disagree?</h3><p>Start with an objection, a real-life example, or a question about the thesis.</p></div> : messages.map((message, index) => <article className={message.role} key={index}><strong>{message.role === "user" ? "You" : "AI debate partner"}</strong><p>{message.content}</p></article>)}{busy && <p role="status">Considering your argument…</p>}</div>
    <form onSubmit={submit}><label htmlFor="argument">Your argument</label><textarea id="argument" placeholder="I disagree because…" value={draft} maxLength={4000} onChange={event => setDraft(event.target.value)} disabled={busy || messages.length >= 24}/><div className="actions"><button type="button" className="secondary" disabled={busy || !messages.length} onClick={() => { setMessages([]); setError(""); }}>Start again</button><button disabled={busy || !draft.trim() || messages.length >= 24}>{busy ? "Thinking…" : "Make your case →"}</button></div>{messages.length >= 24 && <p>You've completed this session. Start again to explore another argument.</p>}</form></>}{error && <p role="alert" className="error">{error}</p>}</section></div></main><footer>Read closely. Question freely.</footer></>;
}
createRoot(document.getElementById("root")!).render(<React.StrictMode><App/></React.StrictMode>);
