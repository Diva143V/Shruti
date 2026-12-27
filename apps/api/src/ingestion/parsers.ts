import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";
import { Readability } from "@mozilla/readability";
import JSZip from "jszip";
import { parseHTML } from "linkedom";
import mammoth from "mammoth";
import {
  assertSafeExternalUrl,
  isPrivateOrReservedIp,
  UnsafeUrlError,
} from "../security/urlGuard.js";
import {
  DocumentParseError,
  type DocumentParser,
  type DocumentParserInput,
  type ParsedDocument,
  type ParsedDocumentPage,
} from "./types.js";

const MAX_DOCUMENT_CHARS = 1_500_000;
const MAX_EPUB_CHAPTERS = 150;
const MAX_EPUB_ENTRY_BYTES = 2 * 1024 * 1024;
const MAX_EPUB_TOTAL_UNCOMPRESSED_BYTES = 16 * 1024 * 1024;
const MAX_WEB_BYTES = 2 * 1024 * 1024;
const MAX_WEB_REDIRECTS = 3;
const PAGES_CHAR_BUDGET = 2_400;
const MAX_DOCX_ENTRY_BYTES = 8 * 1024 * 1024;
const MAX_DOCX_TOTAL_UNCOMPRESSED_BYTES = 16 * 1024 * 1024;
const MAX_EPUB_METADATA_BYTES = 1 * 1024 * 1024;

async function readZipEntryBytes(
  entry: JSZip.JSZipObject,
  maxBytes: number,
  label: string
): Promise<Uint8Array> {
  const stream = entry.nodeStream("nodebuffer") as NodeJS.ReadableStream & {
    destroy?: () => void;
  };
  const chunks: Buffer[] = [];
  let total = 0;
  await new Promise<void>((resolve, reject) => {
    stream.on("data", (chunk: Buffer | string) => {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += bytes.byteLength;
      if (total > maxBytes) {
        stream.destroy?.();
        reject(new DocumentParseError(`${label} exceeds the decompressed size limit.`, 413));
        return;
      }
      chunks.push(bytes);
    });
    stream.on("error", reject);
    stream.on("end", () => resolve());
  });
  return Buffer.concat(chunks, total);
}

async function assertDocxWithinDecompressedLimits(bytes: Uint8Array): Promise<void> {
  const zip = await JSZip.loadAsync(bytes);
  let total = 0;
  for (const name of Object.keys(zip.files)) {
    const entry = zip.files[name];
    if (!entry || entry.dir) continue;
    const entryBytes = await readZipEntryBytes(entry, MAX_DOCX_ENTRY_BYTES, "DOCX archive entry");
    total += entryBytes.byteLength;
    if (total > MAX_DOCX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new DocumentParseError("DOCX archive exceeds the 16 MB decompressed content limit.", 413);
    }
  }
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function titleFromFilename(filename?: string, fallback = "Imported Document"): string {
  if (!filename) return fallback;
  const base = filename.split(/[/\\]/).pop() ?? filename;
  const stripped = base
    .replace(/\.[a-z0-9]{1,8}$/i, "")
    .replace(/[-_]+/g, " ")
    .trim();
  return stripped || fallback;
}

function paginateText(text: string, defaultTitle?: string): ParsedDocumentPage[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  const truncated =
    normalized.length > MAX_DOCUMENT_CHARS ? normalized.slice(0, MAX_DOCUMENT_CHARS) : normalized;
  const paragraphs = truncated
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const pages: ParsedDocumentPage[] = [];
  let buffer = "";
  for (const para of paragraphs) {
    if (buffer && buffer.length + para.length + 2 > PAGES_CHAR_BUDGET) {
      pages.push({
        page: pages.length + 1,
        title: defaultTitle ? `${defaultTitle} (${pages.length + 1})` : undefined,
        text: buffer.trim(),
      });
      buffer = para;
    } else {
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    }
  }
  if (buffer.trim()) {
    pages.push({
      page: pages.length + 1,
      title: defaultTitle ? `${defaultTitle} (${pages.length + 1})` : undefined,
      text: buffer.trim(),
    });
  }
  return pages;
}

function hasZipSignature(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
    (bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08)
  );
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

function extractXmlTag(xml: string, tag: string): string | undefined {
  const re = new RegExp(`<(?:[a-z0-9]+:)?${tag}[^>]*>([\\s\\S]*?)</(?:[a-z0-9]+:)?${tag}>`, "i");
  const match = re.exec(xml);
  return match?.[1] ? decodeXmlEntities(match[1].replace(/<[^>]+>/g, "").trim()) : undefined;
}

function htmlToPlainText(html: string): string {
  const { document } = parseHTML(html);
  for (const tag of ["script", "style", "noscript", "svg"]) {
    for (const el of Array.from(document.querySelectorAll(tag))) {
      el.remove();
    }
  }
  const raw = document.body?.textContent ?? document.documentElement?.textContent ?? "";
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export const docxParser: DocumentParser = {
  format: "docx",
  canHandle(input: DocumentParserInput) {
    const ext = input.filename?.toLowerCase() ?? "";
    const mime = input.mimeType?.toLowerCase() ?? "";
    return (
      ext.endsWith(".docx") ||
      mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    );
  },
  async parse(input: DocumentParserInput): Promise<ParsedDocument> {
    if (!hasZipSignature(input.bytes)) {
      throw new DocumentParseError("Invalid DOCX file signature.");
    }
    try {
      await assertDocxWithinDecompressedLimits(input.bytes);
      const result = await mammoth.extractRawText({ buffer: Buffer.from(input.bytes) });
      const text = result.value.trim();
      if (!text) {
        throw new DocumentParseError("No readable text found inside the DOCX file.", 422);
      }
      const pages = paginateText(text);
      return {
        format: "docx",
        title: titleFromFilename(input.filename, "Word Document"),
        author: "Imported author",
        pages,
        wordCount: countWords(text),
      };
    } catch (err) {
      if (err instanceof DocumentParseError) throw err;
      throw new DocumentParseError("Could not parse DOCX document.", 422);
    }
  },
};

function resolveZipPath(baseDir: string, href: string): string {
  const decoded = decodeURIComponent(href.split("#")[0] ?? "");
  const combined = baseDir ? `${baseDir}/${decoded}` : decoded;
  const parts: string[] = [];
  for (const seg of combined.replace(/\\/g, "/").split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return parts.join("/");
}

export const epubParser: DocumentParser = {
  format: "epub",
  canHandle(input: DocumentParserInput) {
    const ext = input.filename?.toLowerCase() ?? "";
    const mime = input.mimeType?.toLowerCase() ?? "";
    return ext.endsWith(".epub") || mime === "application/epub+zip";
  },
  async parse(input: DocumentParserInput): Promise<ParsedDocument> {
    if (!hasZipSignature(input.bytes)) {
      throw new DocumentParseError("Invalid EPUB archive signature.");
    }
    try {
      const zip = await JSZip.loadAsync(input.bytes);
      const containerFile = zip.file("META-INF/container.xml");
      let opfPath = "";
      if (containerFile) {
        const containerXml = Buffer.from(
          await readZipEntryBytes(containerFile, MAX_EPUB_METADATA_BYTES, "EPUB container")
        ).toString("utf8");
        const fullPathMatch = /full-path="([^"]+)"/i.exec(containerXml);
        opfPath = fullPathMatch?.[1] ?? "";
      }
      if (!opfPath) {
        const candidate = Object.keys(zip.files).find((k) => k.toLowerCase().endsWith(".opf"));
        opfPath = candidate ?? "";
      }
      if (!opfPath) {
        throw new DocumentParseError("EPUB package metadata (OPF) not found.", 422);
      }
      const opfFile = zip.file(opfPath);
      if (!opfFile) {
        throw new DocumentParseError("EPUB package metadata could not be read.", 422);
      }
      const opfXml = Buffer.from(
        await readZipEntryBytes(opfFile, MAX_EPUB_METADATA_BYTES, "EPUB package metadata")
      ).toString("utf8");
      const opfDir = opfPath.includes("/") ? opfPath.slice(0, opfPath.lastIndexOf("/")) : "";
      const title =
        extractXmlTag(opfXml, "title") || titleFromFilename(input.filename, "EPUB Book");
      const author = extractXmlTag(opfXml, "creator") || "Unknown author";

      const manifest = new Map<string, { href: string; mediaType: string }>();
      for (const match of opfXml.matchAll(/<item\s+([^>]+?)\/?\s*>/gi)) {
        const attrs = match[1] ?? "";
        const id = /\bid="([^"]+)"/i.exec(attrs)?.[1];
        const href = /\bhref="([^"]+)"/i.exec(attrs)?.[1];
        const mediaType = /\bmedia-type="([^"]+)"/i.exec(attrs)?.[1] ?? "";
        if (id && href) manifest.set(id, { href, mediaType });
      }

      const spineIds: string[] = [];
      for (const match of opfXml.matchAll(/<itemref\s+([^>]+?)\/?\s*>/gi)) {
        const idref = /\bidref="([^"]+)"/i.exec(match[1] ?? "")?.[1];
        if (idref) spineIds.push(idref);
      }

      const chapterPaths: string[] = [];
      for (const id of spineIds) {
        const item = manifest.get(id);
        if (!item) continue;
        if (item.mediaType && !/html|xml/i.test(item.mediaType)) continue;
        chapterPaths.push(resolveZipPath(opfDir, item.href));
      }

      if (chapterPaths.length === 0) {
        for (const name of Object.keys(zip.files).sort()) {
          if (/\.(xhtml|html|htm)$/i.test(name)) chapterPaths.push(name);
        }
      }

      const pages: ParsedDocumentPage[] = [];
      let totalChars = 0;
      let totalDecompressedBytes = 0;
      for (const path of chapterPaths.slice(0, MAX_EPUB_CHAPTERS)) {
        if (totalChars >= MAX_DOCUMENT_CHARS) break;
        const entry = zip.file(path);
        if (!entry) continue;
        const entryBytes = await readZipEntryBytes(entry, MAX_EPUB_ENTRY_BYTES, "EPUB chapter");
        totalDecompressedBytes += entryBytes.byteLength;
        if (totalDecompressedBytes > MAX_EPUB_TOTAL_UNCOMPRESSED_BYTES) {
          throw new DocumentParseError(
            "EPUB archive exceeds the 16 MB decompressed content limit.",
            413
          );
        }
        const html = Buffer.from(entryBytes).toString("utf8");
        const chapterText = htmlToPlainText(html);
        if (!chapterText || chapterText.length < 20) continue;
        const remaining = MAX_DOCUMENT_CHARS - totalChars;
        const clipped = chapterText.slice(0, remaining);
        totalChars += clipped.length;
        const { document } = parseHTML(html);
        const heading =
          document.querySelector("h1, h2, title")?.textContent?.replace(/\s+/g, " ").trim() ||
          undefined;
        pages.push({
          page: pages.length + 1,
          title: heading,
          text: clipped,
        });
      }

      if (pages.length === 0) {
        throw new DocumentParseError("No readable chapters found inside the EPUB file.", 422);
      }
      const wordCount = pages.reduce((sum, p) => sum + countWords(p.text), 0);
      return {
        format: "epub",
        title,
        author,
        pages,
        wordCount,
      };
    } catch (err) {
      if (err instanceof DocumentParseError) throw err;
      throw new DocumentParseError("Could not parse EPUB archive.", 422);
    }
  },
};

function stripMarkdownFrontmatter(markdown: string): {
  title?: string;
  author?: string;
  body: string;
} {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(markdown);
  if (!match) return { body: markdown };
  const fm = match[1] ?? "";
  const title = /^title:\s*["']?(.+?)["']?\s*$/m.exec(fm)?.[1]?.trim();
  const author = /^author:\s*["']?(.+?)["']?\s*$/m.exec(fm)?.[1]?.trim();
  return { title, author, body: markdown.slice(match[0].length) };
}

function splitMarkdownByHeadings(markdown: string): ParsedDocumentPage[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const pages: ParsedDocumentPage[] = [];
  let currentTitle: string | undefined;
  let buffer: string[] = [];

  const flush = () => {
    const text = buffer.join("\n").trim();
    if (!text) return;
    if (text.length > PAGES_CHAR_BUDGET) {
      for (const sub of paginateText(text, currentTitle)) {
        pages.push({ ...sub, page: pages.length + 1 });
      }
    } else {
      pages.push({ page: pages.length + 1, title: currentTitle, text });
    }
    buffer = [];
  };

  for (const line of lines) {
    const heading = /^#{1,2}\s+(.+)$/.exec(line.trim());
    if (heading) {
      flush();
      currentTitle = heading[1]?.trim();
    } else {
      buffer.push(line);
    }
  }
  flush();
  return pages;
}

export const markdownParser: DocumentParser = {
  format: "markdown",
  canHandle(input: DocumentParserInput) {
    const ext = input.filename?.toLowerCase() ?? "";
    const mime = input.mimeType?.toLowerCase() ?? "";
    return ext.endsWith(".md") || ext.endsWith(".markdown") || mime === "text/markdown";
  },
  async parse(input: DocumentParserInput): Promise<ParsedDocument> {
    const raw = Buffer.from(input.bytes).toString("utf8").replace(/\0/g, "").trim();
    if (!raw) {
      throw new DocumentParseError("The Markdown file is empty.", 422);
    }
    const { title, author, body } = stripMarkdownFrontmatter(raw);
    const pages = splitMarkdownByHeadings(body);
    if (pages.length === 0) {
      throw new DocumentParseError("No readable content found in the Markdown file.", 422);
    }
    const firstHeading = pages[0]?.title;
    return {
      format: "markdown",
      title: title || firstHeading || titleFromFilename(input.filename, "Markdown Note"),
      author: author || "Imported author",
      pages,
      wordCount: pages.reduce((sum, p) => sum + countWords(p.text), 0),
    };
  },
};

export const textParser: DocumentParser = {
  format: "txt",
  canHandle(input: DocumentParserInput) {
    const ext = input.filename?.toLowerCase() ?? "";
    const mime = input.mimeType?.toLowerCase() ?? "";
    return ext.endsWith(".txt") || mime === "text/plain";
  },
  async parse(input: DocumentParserInput): Promise<ParsedDocument> {
    const raw = Buffer.from(input.bytes).toString("utf8").replace(/\0/g, "").trim();
    if (!raw) {
      throw new DocumentParseError("The text file is empty.", 422);
    }
    const pages = paginateText(raw);
    return {
      format: "txt",
      title: titleFromFilename(input.filename, "Text Document"),
      author: "Imported author",
      pages,
      wordCount: countWords(raw),
    };
  },
};

export function parseWebArticleHtml(html: string, sourceUrl: string): ParsedDocument {
  const { document } = parseHTML(html);
  // Set base URI so Readability resolves metadata cleanly.
  try {
    const url = new URL(sourceUrl);
    if (!document.querySelector("base")) {
      const base = document.createElement("base");
      base.setAttribute("href", url.toString());
      document.head?.appendChild(base);
    }
  } catch {
    // Ignore invalid base URL during offline unit parsing.
  }

  const reader = new Readability(document as unknown as Document);
  const article = reader.parse();
  const textContent = (article?.textContent ?? htmlToPlainText(html)).replace(/\r\n/g, "\n").trim();
  if (!textContent || textContent.length < 40) {
    throw new DocumentParseError("Could not extract readable article text from that URL.", 422);
  }
  const pages = paginateText(textContent);
  return {
    format: "web",
    title: article?.title?.trim() || "Web Article",
    author: article?.byline?.trim() || "Web author",
    sourceUrl,
    pages,
    wordCount: countWords(textContent),
    metadata: article?.siteName ? { siteName: article.siteName } : undefined,
  };
}

export interface ResolvedAddress {
  address: string;
  family: 4 | 6;
}

export async function resolvePublicAddresses(hostname: string): Promise<ResolvedAddress[]> {
  const bare = hostname.replace(/^\[|\]$/g, "");
  const literalVersion = isIP(bare);
  if (literalVersion !== 0) {
    if (isPrivateOrReservedIp(bare)) {
      throw new UnsafeUrlError("Private, loopback, or reserved IP addresses are not allowed.");
    }
    return [{ address: bare, family: literalVersion === 6 ? 6 : 4 }];
  }
  let addresses: Array<{ address: string; family?: number }>;
  try {
    addresses = await lookup(bare, { all: true, verbatim: true });
  } catch {
    throw new DocumentParseError("Could not resolve the article hostname.", 502);
  }
  if (addresses.length === 0) {
    throw new DocumentParseError("Hostname did not resolve to any IP address.", 502);
  }
  const validated: ResolvedAddress[] = [];
  for (const entry of addresses) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new UnsafeUrlError("Resolved host points to a private or reserved IP address.");
    }
    const family = entry.family === 6 || isIP(entry.address) === 6 ? 6 : 4;
    validated.push({ address: entry.address, family });
  }
  return validated;
}

/**
 * Returns a Node DNS `lookup` callback pinned to a single pre-validated IP so
 * outbound HTTP/HTTPS requests cannot be redirected to a different IP via DNS rebinding.
 */
export function createPinnedLookup(pinned: ResolvedAddress) {
  return (
    _hostname: string,
    opts: { all?: boolean } | number,
    callback: (
      err: NodeJS.ErrnoException | null,
      address: string | Array<{ address: string; family: number }>,
      family?: number
    ) => void
  ) => {
    const wantsAll = typeof opts === "object" && opts !== null && Boolean(opts.all);
    if (wantsAll) {
      callback(null, [{ address: pinned.address, family: pinned.family }]);
      return;
    }
    callback(null, pinned.address, pinned.family);
  };
}

export interface PinnedFetchOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBytes?: number;
}

function isRetryableConnectError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as NodeJS.ErrnoException).code;
  return (
    code === "ENETUNREACH" ||
    code === "EHOSTUNREACH" ||
    code === "ECONNREFUSED" ||
    code === "ETIMEDOUT" ||
    code === "EADDRNOTAVAIL"
  );
}

/**
 * Issues an HTTP or HTTPS GET pinned to a pre-validated IP while preserving
 * the original `Host` header, TLS SNI `servername`, and certificate verification.
 */
export async function fetchPinnedUrl(
  url: URL,
  pinned: ResolvedAddress,
  options: PinnedFetchOptions = {}
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const maxBytes = options.maxBytes ?? MAX_WEB_BYTES;
  const bareHostname = url.hostname.replace(/^\[|\]$/g, "");
  const isHttps = url.protocol === "https:";
  const transport = isHttps ? https : http;
  const limitMessage =
    maxBytes === MAX_WEB_BYTES
      ? "Article exceeds the 2 MB import limit."
      : `Article exceeds the ${maxBytes} byte import limit.`;

  return new Promise<Response>((resolve, reject) => {
    let settled = false;
    let cancelledByCaller = false;
    let receivedBytes = 0;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(err);
    };

    const req = transport.request(
      url,
      {
        method: "GET",
        agent: false,
        headers: {
          ...options.headers,
          Host: url.host,
        },
        lookup: createPinnedLookup(pinned) as http.RequestOptions["lookup"],
        ...(isHttps && isIP(bareHostname) === 0 ? { servername: bareHostname } : {}),
      },
      (res) => {
        const headers = new Headers();
        for (const [key, value] of Object.entries(res.headers)) {
          if (Array.isArray(value)) {
            for (const item of value) headers.append(key, item);
          } else if (typeof value === "string") {
            headers.set(key, value);
          }
        }
        const status = res.statusCode ?? 502;
        if (status >= 300 && status < 400) {
          res.resume();
          req.destroy();
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve(new Response(null, { status, headers }));
          return;
        }

        const declaredLength = Number.parseInt(headers.get("content-length") ?? "", 10);
        if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
          res.destroy();
          req.destroy();
          fail(new DocumentParseError(limitMessage, 413));
          return;
        }

        let streamClosed = false;
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            const closeWithError = (err: Error) => {
              if (streamClosed) return;
              streamClosed = true;
              clearTimeout(timer);
              res.destroy();
              req.destroy();
              try {
                controller.error(err);
              } catch {
                // already closed/cancelled
              }
            };

            res.on("data", (chunk: Buffer) => {
              if (streamClosed) return;
              receivedBytes += chunk.byteLength;
              if (receivedBytes > maxBytes) {
                closeWithError(new DocumentParseError(limitMessage, 413));
                return;
              }
              try {
                controller.enqueue(new Uint8Array(chunk));
              } catch {
                streamClosed = true;
                clearTimeout(timer);
                res.destroy();
                req.destroy();
              }
            });
            res.on("end", () => {
              if (streamClosed) return;
              streamClosed = true;
              clearTimeout(timer);
              try {
                controller.close();
              } catch {
                // already closed/cancelled
              }
            });
            res.on("error", (err) => {
              closeWithError(err instanceof Error ? err : new Error("Stream error"));
            });
            res.on("close", () => {
              if (streamClosed || cancelledByCaller || res.readableEnded) return;
              closeWithError(new Error("Connection closed before response completed."));
            });
          },
          cancel() {
            cancelledByCaller = true;
            streamClosed = true;
            clearTimeout(timer);
            res.destroy();
            req.destroy();
          },
        });

        if (settled) {
          cancelledByCaller = true;
          res.destroy();
          req.destroy();
          return;
        }
        settled = true;
        resolve(new Response(body, { status, headers }));
      }
    );

    const timer = setTimeout(() => {
      req.destroy(new Error("Request timed out"));
    }, timeoutMs);
    timer.unref?.();

    req.on("error", (err) => {
      fail(err instanceof Error ? err : new Error("Network error"));
    });
    req.end();
  });
}

export async function fetchAndParseWebArticle(
  rawUrl: string,
  options: {
    fetchImpl?: typeof fetch;
    pinnedFetchImpl?: typeof fetchPinnedUrl;
    resolveHost?: (hostname: string) => Promise<ResolvedAddress[] | undefined> | Promise<void>;
    timeoutMs?: number;
  } = {}
): Promise<ParsedDocument> {
  const resolveHost = options.resolveHost ?? resolvePublicAddresses;
  const pinnedFetchImpl = options.pinnedFetchImpl ?? fetchPinnedUrl;
  const timeoutMs = options.timeoutMs ?? 10_000;

  let currentUrl = assertSafeExternalUrl(rawUrl, { allowHttp: true });

  for (let hop = 0; hop <= MAX_WEB_REDIRECTS; hop += 1) {
    const resolvedResult = await resolveHost(currentUrl.hostname);
    const resolvedAddresses = Array.isArray(resolvedResult) ? resolvedResult : undefined;
    if (resolvedAddresses) {
      if (resolvedAddresses.length === 0) {
        throw new DocumentParseError("Hostname did not resolve to any IP address.", 502);
      }
      for (const entry of resolvedAddresses) {
        if (isPrivateOrReservedIp(entry.address)) {
          throw new UnsafeUrlError("Resolved host points to a private or reserved IP address.");
        }
      }
    }

    const requestHeaders = {
      Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
      "User-Agent": "ShrutiReader/2.0 (+https://shruti.app)",
    };

    const controller = new AbortController();
    const timer = options.fetchImpl ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
    let response: Response;
    try {
      if (options.fetchImpl) {
        response = await options.fetchImpl(currentUrl.toString(), {
          method: "GET",
          redirect: "manual",
          signal: controller.signal,
          headers: requestHeaders,
        });
      } else {
        if (!resolvedAddresses?.length) {
          throw new DocumentParseError("Could not pin a resolved IP address for fetch.", 502);
        }
        const candidates = [
          ...resolvedAddresses.filter((entry) => entry.family === 4),
          ...resolvedAddresses.filter((entry) => entry.family === 6),
        ];
        let fetched: Response | undefined;
        let lastConnectError: unknown;
        for (let i = 0; i < candidates.length; i += 1) {
          try {
            fetched = await pinnedFetchImpl(currentUrl, candidates[i], {
              headers: requestHeaders,
              timeoutMs,
              maxBytes: MAX_WEB_BYTES,
            });
            break;
          } catch (err) {
            lastConnectError = err;
            if (i + 1 < candidates.length && isRetryableConnectError(err)) {
              continue;
            }
            throw err;
          }
        }
        if (!fetched) {
          throw lastConnectError ?? new DocumentParseError("Could not fetch the article URL.", 502);
        }
        response = fetched;
      }
    } catch (error) {
      if (timer) clearTimeout(timer);
      if (error instanceof DocumentParseError || error instanceof UnsafeUrlError) {
        throw error;
      }
      throw new DocumentParseError("Could not fetch the article URL.", 502);
    }

    try {
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel().catch(() => {});
        const location = response.headers.get("location");
        if (!location) {
          throw new DocumentParseError("Redirect response was missing a Location header.", 502);
        }
        if (hop === MAX_WEB_REDIRECTS) {
          throw new DocumentParseError("Too many redirects while fetching the article.", 400);
        }
        const next = new URL(location, currentUrl);
        currentUrl = assertSafeExternalUrl(next.toString(), { allowHttp: true });
        continue;
      }

      if (!response.ok) {
        await response.body?.cancel().catch(() => {});
        throw new DocumentParseError(`Article fetch failed with status ${response.status}.`, 502);
      }

      const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
      if (contentType && !contentType.includes("html") && !contentType.includes("text/plain")) {
        await response.body?.cancel().catch(() => {});
        throw new DocumentParseError("Only HTML or plain-text article pages can be imported.", 415);
      }

      const declaredLength = Number.parseInt(response.headers.get("content-length") ?? "", 10);
      if (Number.isFinite(declaredLength) && declaredLength > MAX_WEB_BYTES) {
        await response.body?.cancel().catch(() => {});
        throw new DocumentParseError("Article exceeds the 2 MB import limit.", 413);
      }

      let rawBytes: Uint8Array;
      if (response.body) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let totalBytes = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          totalBytes += value.byteLength;
          if (totalBytes > MAX_WEB_BYTES) {
            await reader.cancel().catch(() => {});
            throw new DocumentParseError("Article exceeds the 2 MB import limit.", 413);
          }
          chunks.push(value);
        }
        rawBytes = Buffer.concat(chunks, totalBytes);
      } else {
        rawBytes = new Uint8Array(await response.arrayBuffer());
        if (rawBytes.length > MAX_WEB_BYTES) {
          throw new DocumentParseError("Article exceeds the 2 MB import limit.", 413);
        }
      }
      const html = Buffer.from(rawBytes).toString("utf8");
      return parseWebArticleHtml(html, currentUrl.toString());
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  throw new DocumentParseError("Too many redirects while fetching the article.", 400);
}
