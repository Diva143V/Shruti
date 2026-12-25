import {
  ArrowRight,
  Bookmark,
  BookOpen,
  Brain,
  Headphones,
  Mic,
  ShieldCheck,
  Sparkles,
  Users,
} from "lucide-react";
import type { Book, HealthResponse } from "@book-tale/shared";
import { BookCover } from "./BookCover";

const PILOT_IDS = ["on-liberty", "meditations", "the-republic"];

export function Home({
  books,
  health,
  onStart,
}: {
  books: Book[];
  health?: HealthResponse;
  onStart: (book: Book) => void;
}) {
  const featured = PILOT_IDS.map((id) => books.find((b) => b.id === id)).filter(
    (b): b is Book => Boolean(b)
  );
  const sampleCount = books.filter((b) => b.source === "sample").length;
  const fallbackBook = featured[0] ?? books[0];

  return (
    <main className="home-page">
      <section className="home-hero">
        <div className="home-hero-copy">
          <span className="eyebrow">
            <Sparkles size={13} /> Socratic Book Debate Partner
          </span>
          <h1>Read a book. Then argue with it.</h1>
          <p className="home-subtitle">
            Most summaries hand you answers. Book Tale puts you across the table from an AI
            debate partner that defends the author’s strongest case, pushes back on your
            assumptions, and asks the question that sharpens your thinking.
          </p>
          <div className="home-hero-actions">
            <a className="primary home-cta" href="#/library">
              Explore the library <ArrowRight size={17} />
            </a>
            {fallbackBook && (
              <button
                type="button"
                className="outline home-cta"
                onClick={() => onStart(fallbackBook)}
              >
                <BookOpen size={16} /> Try {fallbackBook.title}
              </button>
            )}
          </div>
          <div className="home-stats">
            <span>
              <strong>{sampleCount || 24}</strong> curated books
            </span>
            <span className="dot-sep" aria-hidden="true">·</span>
            <span>
              <strong>PDF</strong> upload support
            </span>
            <span className="dot-sep" aria-hidden="true">·</span>
            <span>
              <strong>{health?.voiceReady ? "Voice + text" : "Text ready"}</strong>
            </span>
          </div>
        </div>

        <div className="home-preview" aria-label="Example debate preview">
          <div className="preview-card">
            <div className="preview-card-head">
              <div className="preview-book-tag">
                <BookOpen size={13} />
                <span>On Liberty · John Stuart Mill</span>
              </div>
              <span className="preview-brief-pill">
                <Headphones size={12} /> Brief Me
              </span>
            </div>

            <div className="preview-msg preview-user">
              <span className="preview-speaker">You</span>
              <p>
                Free speech breaks down when misinformation spreads online faster than anyone can
                answer it.
              </p>
            </div>

            <div className="preview-msg preview-ai">
              <span className="preview-speaker">AI debate partner</span>
              <p>
                Mill worries that letting authorities decide what counts as false weakens public
                judgment even when they mean well. Where would you draw the line between direct
                harm and an idea that is simply unpopular?
              </p>
              <div className="preview-meta">
                <span className="preview-memory-chip">
                  <Brain size={11} /> Remembers your past debates
                </span>
                <span className="preview-voice-chip">
                  <Mic size={11} /> Interrupt aloud
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="home-section" aria-labelledby="how-it-works-heading">
        <div className="home-section-head">
          <span className="eyebrow">Simple 3-step loop</span>
          <h2 id="how-it-works-heading">How Book Tale works</h2>
        </div>

        <div className="home-steps">
          <article className="home-step-card">
            <span className="step-num">01</span>
            <h3>Pick a book or bring a PDF</h3>
            <p>
              Start with {sampleCount || 24} classic and contemporary titles, or drag in any
              text-based PDF up to 20&nbsp;MB — we’ll draft the thesis, starter prompts, and
              cite real page numbers.
            </p>
          </article>

          <article className="home-step-card">
            <span className="step-num">02</span>
            <h3>Listen, interrupt &amp; push back</h3>
            <p>
              Hit <strong>Brief Me</strong> for a 60-second spoken overview, then tap{" "}
              <strong>Speak</strong> (or type) to debate turn by turn. You can pause mid-briefing
              to challenge any claim right away.
            </p>
          </article>

          <article className="home-step-card">
            <span className="step-num">03</span>
            <h3>Keep recaps &amp; spot patterns</h3>
            <p>
              Generate a grounded <strong>Recap</strong> and save to your{" "}
              <strong>Debate Journal</strong>. Over time, private memory flags contradictions
              across books — and clubs can share approved objections.
            </p>
          </article>
        </div>
      </section>

      <section className="home-section" aria-labelledby="features-heading">
        <div className="home-section-head">
          <span className="eyebrow">Built for honest thinking</span>
          <h2 id="features-heading">Why it feels different from a normal chatbot</h2>
        </div>

        <div className="home-features">
          <div className="feature-item">
            <span className="feature-icon" aria-hidden="true">
              <Sparkles size={18} />
            </span>
            <div>
              <h3>No empty flattery</h3>
              <p>
                Instead of agreeing with everything you say, the partner steelmans the author’s
                position and ends every turn with one focused question.
              </p>
            </div>
          </div>

          <div className="feature-item">
            <span className="feature-icon" aria-hidden="true">
              <ShieldCheck size={18} />
            </span>
            <div>
              <h3>Grounded &amp; transparent</h3>
              <p>
                PDF debates verify every page reference and quote against retrieved passages,
                and say plainly when the text doesn’t cover your question.
              </p>
            </div>
          </div>

          <div className="feature-item">
            <span className="feature-icon" aria-hidden="true">
              <Mic size={18} />
            </span>
            <div>
              <h3>Real-time voice, typed fallback</h3>
              <p>
                Powered by Sarvam AI speech-to-text and streaming voice with instant interruption.
                Prefer silence? The full debate works cleanly by typing.
              </p>
            </div>
          </div>

          <div className="feature-item">
            <span className="feature-icon" aria-hidden="true">
              <Users size={18} />
            </span>
            <div>
              <h3>Private memory &amp; book clubs</h3>
              <p>
                Your reading history stays isolated to your session{health?.dbReady ? " and synced safely to Supabase" : ""}.
                Share short objections with a club behind a simple group code and approval queue.
              </p>
            </div>
          </div>
        </div>
      </section>

      {featured.length > 0 && (
        <section className="home-section" aria-labelledby="featured-heading">
          <div className="home-section-head home-section-head-row">
            <div>
              <span className="eyebrow">Reviewed starter editions</span>
              <h2 id="featured-heading">Start with a classic</h2>
            </div>
            <a className="text-button home-view-all" href="#/library">
              View all {sampleCount} books <ArrowRight size={15} />
            </a>
          </div>

          <div className="home-featured-grid">
            {featured.map((book) => (
              <button
                type="button"
                key={book.id}
                className="home-featured-card"
                onClick={() => onStart(book)}
              >
                <div className="home-featured-cover">
                  <BookCover book={book} />
                </div>
                <div className="home-featured-copy">
                  <span className="pill pill-genre pill-sm">{book.genre}</span>
                  <h3>{book.title}</h3>
                  <small>{book.author}</small>
                  <p>{book.thesis}</p>
                  <span className="home-featured-link">
                    Debate this book <ArrowRight size={14} />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="home-cta-band">
        <div>
          <h2>Ready to test what you really think?</h2>
          <p>
            Pick a book from the shelf, upload a PDF you’re reading, or check your saved
            debates in the Journal.
          </p>
        </div>
        <div className="home-cta-band-actions">
          <a className="primary home-cta" href="#/library">
            Browse the library <ArrowRight size={17} />
          </a>
          <a className="outline home-cta" href="#/journal">
            <Bookmark size={16} /> Open Journal
          </a>
        </div>
      </section>

      <footer className="home-footer">
        <small>
          Book Tale uses Sarvam AI to process audio and text during live debates. Public-domain
          pilot cards use original paraphrases; contemporary novels include discussion themes only
          with no copyrighted text.
        </small>
      </footer>
    </main>
  );
}
