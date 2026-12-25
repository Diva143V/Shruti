import { ArrowRight, BookOpen, Mic, NotebookPen } from "lucide-react";
import type { Book } from "@book-tale/shared";
import { BookCover } from "./BookCover";
import "./Home.css";

const FEATURED_IDS = ["on-liberty", "meditations", "the-republic"];

const readingSteps = [
  { icon: BookOpen, title: "Read or listen", detail: "Engage with the text at your pace.", href: "#/read/" },
  { icon: Mic, title: "Debate", detail: "Test your ideas in a voice or text debate.", href: "#/debate/" },
  { icon: NotebookPen, title: "Save your thoughts", detail: "Keep your arguments and insights in the journal.", href: "#/journal" },
];

export function Home({ books, onStart }: {
  books: Book[];
  onStart: (book: Book) => void;
}) {
  const featured = FEATURED_IDS
    .map(id => books.find(book => book.id === id))
    .filter((book): book is Book => Boolean(book));
  const firstBook = featured[0] ?? books[0];

  return (
    <main className="home-page">
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-hero-copy">
          <h1 id="home-title">Read deeply.<br /><em>Debate boldly.</em></h1>
          <p>Read or listen to a book, then test your ideas in a voice or text debate.</p>
          <div className="home-hero-actions">
            <a className="primary" href="#/library">Explore library <ArrowRight size={17} /></a>
            {firstBook && (
              <button type="button" className="outline" onClick={() => onStart(firstBook)}>
                <span>Try <i>{firstBook.title}</i></span>
              </button>
            )}
          </div>
        </div>
        <div className="home-hero-art" aria-hidden="true">
          <img src="/reading-room.webp" alt="" fetchPriority="high" />
        </div>
      </section>

      {featured.length > 0 && (
        <section className="home-section" aria-labelledby="featured-heading">
          <div className="home-section-head">
            <h2 id="featured-heading">Pick a book to begin</h2>
            <a href="#/library">View the library <ArrowRight size={17} /></a>
          </div>
          <div className="home-featured-grid">
            {featured.map(book => (
              <article className="home-featured-card" key={book.id}>
                <div className="home-featured-cover"><BookCover book={book} /></div>
                <div className="home-featured-copy">
                  <h3>{book.title}</h3>
                  <p>{book.author}</p>
                  <button type="button" className="primary btn-sm" onClick={() => onStart(book)} aria-label={`Read ${book.title}`}>
                    Read
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <nav className="home-journey" aria-label="Reading, debate, and journal">
        {readingSteps.map(({ icon: Icon, title, detail, href }) => (
          <a href={href} key={href}>
            <Icon size={35} strokeWidth={1.5} aria-hidden="true" />
            <span><strong>{title}</strong><small>{detail}</small></span>
          </a>
        ))}
      </nav>

      <footer className="home-footer">
        <a className="home-footer-brand" href="#/"><BookOpen size={20} /> Shruti</a>
        <small>Live voice and text are processed by Sarvam AI.</small>
      </footer>
    </main>
  );
}
