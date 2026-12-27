import { createRoot } from "react-dom/client";
import "./brand.css";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Home } from "./components/Home";

// Existing bookmarks used the hash router directly on the root entry.
if (/^#\/(?:library|read|story|debate|journal|login|register|profile)(?:\/|$)/.test(location.hash)) {
  location.replace("/app/" + location.search + location.hash);
} else {
  createRoot(document.getElementById("root")!).render(
    <ErrorBoundary fallbackHomeHref="/">
      <Home />
    </ErrorBoundary>
  );
}
