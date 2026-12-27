import { Component, type ErrorInfo, type ReactNode } from "react";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  { children: ReactNode; fallbackHomeHref?: string },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || "An unexpected rendering error occurred.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Shruti UI error boundary caught:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="empty-state" role="alert" style={{ minHeight: "60vh", padding: "3rem 1.5rem" }}>
          <h1>Something went wrong.</h1>
          <p>{this.state.message}</p>
          <div style={{ display: "flex", gap: "0.75rem", justifyContent: "center", flexWrap: "wrap" }}>
            <button type="button" className="primary" onClick={() => location.reload()}>
              Reload page
            </button>
            <a
              className="outline"
              href={this.props.fallbackHomeHref ?? "#/library"}
              onClick={() => this.setState({ hasError: false, message: "" })}
            >
              Back to library
            </a>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
