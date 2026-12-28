import type { Book } from "@book-tale/shared";
import {
  type Dispatch,
  type RefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
} from "react";
import { request } from "../api";

export function useCatalogSync(
  scope: string,
  enabled: boolean,
  activeScope: RefObject<string>,
  setBooks: Dispatch<SetStateAction<Book[]>>
) {
  const pending = useRef<AbortController | null>(null);
  const key = `shruti:catalog-change:${scope}`;

  const announceChange = useCallback(() => {
    pending.current?.abort();
    pending.current = null;
    try {
      // Notify other tabs without putting the catalog or uploaded book data in localStorage.
      window.localStorage.setItem(key, crypto.randomUUID());
    } catch {
      // Focus and reconnect still refresh the catalog if storage is unavailable.
    }
  }, [key]);

  useEffect(() => {
    if (!enabled) return;

    const refresh = (replacePending = false) => {
      if (activeScope.current !== scope || (pending.current && !replacePending)) return;
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      void request<Book[]>("/api/books", { signal: controller.signal, cache: "no-store" })
        .then((nextBooks) => {
          if (
            !Array.isArray(nextBooks) ||
            controller.signal.aborted ||
            pending.current !== controller ||
            activeScope.current !== scope
          )
            return;
          setBooks((current) =>
            JSON.stringify(current) === JSON.stringify(nextBooks) ? current : nextBooks
          );
        })
        .catch(() => {
          // A background failure should leave the current books available.
        })
        .finally(() => {
          if (pending.current === controller) pending.current = null;
        });
    };

    let lastForegroundSync = 0;
    const onFocus = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastForegroundSync < 2000) return;
      lastForegroundSync = Date.now();
      refresh();
    };
    const onOnline = () => refresh(true);
    const onStorage = (event: StorageEvent) => {
      if (event.key === key && event.newValue) refresh(true);
    };

    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onFocus);
      pending.current?.abort();
      pending.current = null;
    };
  }, [activeScope, enabled, key, scope, setBooks]);

  return announceChange;
}
