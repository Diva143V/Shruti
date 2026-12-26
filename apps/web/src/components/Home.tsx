import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowDown, ArrowRight, AudioLines, BookOpen, Headphones, Mic, Play, Sparkles, Square } from "lucide-react";
import { useBookScroll } from "./useBookScroll";
import "./Home.css";

const library = "/app/#/library";

const chapters = [
  { label: "Cover", destination: "#cover" },
  { label: "Open book", destination: "#open-book" },
  { label: "Your turn", destination: "#your-turn" },
];

const exchanges = [
  {
    label: "Duty and doubt",
    question: "If doing my duty hurts someone I love, why should I do it?",
    answer: "Start by asking what makes it your duty. If you act from fear of disappointing others, that is a different thing from acting because you believe it is right. But if you walk away, who bears the cost of your refusal?",
  },
  {
    label: "Action and results",
    question: "If I let go of the outcome, what keeps me from doing careless work?",
    answer: "Care for the work is different from needing it to end in your favor. You can prepare carefully, choose the best action you see, and still admit that the result depends on more than you. Which part of the work is yours to do?",
  },
];

const shelf = [
  { cover: "mahabharata.webp", title: "Mahābhārata" },
  { cover: "upanishads.webp", title: "The Principal Upaniṣads" },
  { cover: "bhagavad-gita.webp", title: "Bhagavad Gītā" },
  { cover: "project-hail-mary.jpg", title: "Project Hail Mary" },
  { cover: "normal-people.jpg", title: "Normal People" },
];

const leaves = [
  { x: 12, y: 61, angle: -48, speed: 1.4, size: 56 },
  { x: 22, y: 20, angle: 28, speed: .8, size: 39 },
  { x: 33, y: 77, angle: -23, speed: 1.05, size: 64 },
  { x: 52, y: 19, angle: -33, speed: 1.65, size: 49 },
  { x: 67, y: 71, angle: 38, speed: .9, size: 58 },
  { x: 77, y: 26, angle: 21, speed: 1.6, size: 46 },
  { x: 85, y: 55, angle: -26, speed: 1.25, size: 67 },
  { x: 93, y: 33, angle: 67, speed: 1.1, size: 31 },
];

const sparks = Array.from({ length: 19 }, (_, index) => ({
  x: (index * 37 + 11) % 99,
  y: (index * 53 + 17) % 92,
  delay: -(index * 0.83) % 10,
}));

function BookArt() {
  return (
    <div className="landing-book">
      <div className="landing-cover-base" />
      <div className="landing-page-block" />
      <div className="landing-book-spine" />
      <div className="landing-paper landing-book-end">
        <span className="landing-print-rule" />
        <p>What would<br /><em>you ask?</em></p>
        <span className="landing-print-rule" />
      </div>
      <div className="landing-leaf landing-leaf-last">
        <div className="landing-paper landing-face landing-face-front landing-book-illustration">
          <img src="/landing-gita.webp" alt="" width="720" height="960" />
        </div>
        <div className="landing-paper landing-face landing-face-back landing-print-guide">
          <span className="landing-print-rule" />
          <div><BookOpen /><span>Read</span></div>
          <div><Headphones /><span>Listen</span></div>
          <div><Mic /><span>Debate</span></div>
          <span className="landing-print-rule" />
        </div>
      </div>
      <div className="landing-leaf landing-leaf-intro">
        <div className="landing-paper landing-face landing-face-front landing-flyleaf">
          <BookOpen size={39} strokeWidth={1.15} />
          <span>Shruti</span>
        </div>
        <div className="landing-paper landing-face landing-face-back landing-book-title">
          <small>The reader asks</small>
          <span className="landing-print-rule" />
          <p>“{exchanges[0].question}”</p>
          <span className="landing-print-rule" />
        </div>
      </div>
      <div className="landing-leaf landing-leaf-cover">
        <div className="landing-face landing-face-front landing-book-cover">
          <div className="landing-cover-border">
            <strong>Shruti</strong>
          </div>
        </div>
        <div className="landing-face landing-face-back landing-cover-inside" />
      </div>
    </div>
  );
}

function LibraryLink({ children, className = "" }: { children: string; className?: string }) {
  return <a className={`landing-cta ${className}`} href={library}>{children}<ArrowRight size={17} aria-hidden="true" /></a>;
}

function DebatePreview() {
  const [selected, setSelected] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const speech = useRef<SpeechSynthesisUtterance | null>(null);
  const exchange = exchanges[selected];

  function stopPlayback() {
    if (!speech.current) return;
    speech.current = null;
    window.speechSynthesis.cancel();
  }

  useEffect(() => () => {
    if (speech.current) {
      speech.current = null;
      window.speechSynthesis.cancel();
    }
  }, []);

  function selectPrompt(index: number) {
    if (index === selected) return;
    stopPlayback();
    setPlaying(false);
    setAudioError(false);
    setSelected(index);
  }

  function playReply() {
    if (speech.current) {
      stopPlayback();
      setPlaying(false);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(exchange.answer);
    utterance.lang = "en";
    utterance.rate = .89;
    function finish(failed: boolean) {
      if (speech.current !== utterance) return;
      speech.current = null;
      setPlaying(false);
      setAudioError(failed);
    }
    utterance.onend = () => finish(false);
    utterance.onerror = () => finish(true);
    speech.current = utterance;
    setAudioError(false);
    setPlaying(true);
    window.speechSynthesis.speak(utterance);
  }

  return (
    <section id="sample-debate" className="landing-debate-preview" aria-labelledby="preview-title">
      <div className="landing-preview-copy">
        <p className="landing-edition">A sample debate · Bhagavad Gītā</p>
        <h2 id="preview-title">Go a round <em>with the book.</em></h2>
        <p>Pick a question to see how Shruti might respond from Krishna’s perspective.</p>
        <div className="landing-prompts" role="group" aria-label="Sample questions">
          {exchanges.map(({ label }, index) => (
            <button key={label} type="button" aria-pressed={selected === index} onClick={() => selectPrompt(index)}>
              {label}<ArrowRight size={15} aria-hidden="true" />
            </button>
          ))}
        </div>
      </div>
      <div className="landing-folio">
        <div className="landing-folio-spread" aria-live="polite" aria-atomic="true">
          <div className="landing-folio-page landing-folio-reader">
            <span><Mic size={15} aria-hidden="true" /> The reader</span>
            <p>“{exchange.question}”</p>
          </div>
          <div className="landing-folio-page landing-folio-reply">
            <span><AudioLines size={16} aria-hidden="true" /> Krishna’s perspective</span>
            <p>{exchange.answer}</p>
          </div>
        </div>
        {"speechSynthesis" in window && "SpeechSynthesisUtterance" in window && (
          <div className="landing-folio-controls">
            <button type="button" onClick={playReply}>
              {playing ? <Square size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
              {playing ? "Stop playback" : "Listen to the reply"}
            </button>
            <span role="status">{audioError ? "Voice playback is unavailable." : "Browser voice preview"}</span>
          </div>
        )}
      </div>
    </section>
  );
}

export function Home() {
  const [prefersMotion, setPrefersMotion] = useState(
    () => !window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
  const [motionOverride, setMotionOverride] = useState<boolean>();
  const motion = motionOverride ?? prefersMotion;
  const { story, stage, chapter } = useBookScroll(motion);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setPrefersMotion(!preference.matches);
    preference.addEventListener("change", sync);
    return () => preference.removeEventListener("change", sync);
  }, []);

  return (
    <div className="landing" data-motion={motion ? "on" : "off"}>
      <a className="landing-skip" href="#landing-content">Skip to content</a>
      <header className="landing-header">
        <a className="landing-brand" href="/" aria-label="Shruti home">
          <BookOpen size={26} strokeWidth={1.55} aria-hidden="true" /> Shruti
        </a>
        <nav aria-label="Homepage navigation">
          <button className="landing-motion" type="button" aria-pressed={motion}
            onClick={() => setMotionOverride(!motion)}>
            <Sparkles size={15} aria-hidden="true" /> Motion
          </button>
          <LibraryLink className="landing-cta-outline">Enter library</LibraryLink>
        </nav>
      </header>

      <nav className="landing-chapter-rail" aria-label="Story chapters">
        {chapters.map(({ label, destination }, index) => (
          <a key={destination} href={destination} aria-current={chapter === index ? "location" : undefined}>
            <span>{label}</span><i aria-hidden="true" />
          </a>
        ))}
      </nav>

      <main id="landing-content" tabIndex={-1}>
        <div ref={story} className="landing-story">
          <div ref={stage} className="landing-stage" aria-hidden="true">
            <div className="landing-stage-light" />
            <div className="landing-stage-reading-light" />
            <div className="landing-orbit" />
            <div className="landing-dust">
              {sparks.map((spark, index) => (
                <i key={index} style={{
                  left: `${spark.x}%`,
                  top: `${spark.y}%`,
                  animationDelay: `${spark.delay}s`,
                } satisfies CSSProperties} />
              ))}
            </div>
            <div className="landing-book-position">
              <div className="landing-book-shadow" />
              <BookArt />
            </div>
            <div className="landing-loose-pages">
              {leaves.map(leaf => (
                <i key={leaf.x} style={{
                  left: `${leaf.x}%`,
                  top: `${leaf.y}%`,
                  width: `${leaf.size}px`,
                  "--leaf-angle": `${leaf.angle}deg`,
                  "--leaf-speed": leaf.speed,
                } as CSSProperties} />
              ))}
            </div>
          </div>

          <div className="landing-chapters">
            <section id="cover" className="landing-chapter landing-intro" aria-labelledby="landing-title">
              <div className="landing-chapter-copy">
                <h1 id="landing-title">Some books<br /><em>talk back.</em></h1>
                <p>Read or listen first. Then challenge the book aloud and hear a reply from the author’s perspective.</p>
                <div className="landing-hero-actions">
                  <a className="landing-cta" href="#sample-debate"><Mic size={17} aria-hidden="true" /> Try a sample debate</a>
                  <a className="landing-text-link" href={library}>Explore the library <ArrowRight size={16} aria-hidden="true" /></a>
                </div>
              </div>
              {motion && <a className="landing-scroll-cue" href="#open-book">
                Scroll to open the book <ArrowDown size={17} strokeWidth={1.5} aria-hidden="true" />
              </a>}
            </section>

            <section id="open-book" className="landing-chapter landing-open-chapter" aria-labelledby="open-title">
              <div className="landing-open-caption">
                <h2 id="open-title">What would the book say?</h2>
                <a href="#your-turn">Turn the page <ArrowDown size={15} aria-hidden="true" /></a>
              </div>
            </section>

            <section id="your-turn" className="landing-chapter landing-final" aria-labelledby="turn-title">
              <div className="landing-chapter-copy">
                <h2 id="turn-title">The next page<br /><em>is yours.</em></h2>
                <a className="landing-cta" href="#sample-debate">Try a sample debate <ArrowDown size={17} aria-hidden="true" /></a>
              </div>
            </section>
          </div>
        </div>
        <DebatePreview />
        <section id="enter-library" className="landing-library" aria-labelledby="shelf-title">
          <div>
            <h2 id="shelf-title">Find a book worth <em>arguing with.</em></h2>
            <p>Choose from the library or bring your own PDF.</p>
            <LibraryLink>Enter the library</LibraryLink>
          </div>
          <div className="landing-shelf">
            {shelf.map(({ cover, title }) => <img key={cover} src={`/covers/${cover}`} alt={title} width="168" height="236" loading="lazy" />)}
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <a className="landing-brand" href="/"><BookOpen size={23} aria-hidden="true" /> Shruti</a>
        <a href={library}>Library <ArrowRight size={15} aria-hidden="true" /></a>
      </footer>
    </div>
  );
}
