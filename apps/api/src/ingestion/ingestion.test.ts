import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import test from "node:test";
import JSZip from "jszip";
import { UnsafeUrlError } from "../security/urlGuard.js";
import {
  chunkDocumentPages,
  createPinnedLookup,
  DocumentParseError,
  fetchAndParseWebArticle,
  fetchPinnedUrl,
  parseDocument,
  parseWebArticleHtml,
  type ResolvedAddress,
} from "./index.js";

test("parseDocument handles Markdown frontmatter, headings, and plain text", async () => {
  const md = [
    "---",
    'title: "Notes on Dharma"',
    'author: "Scholar A"',
    "---",
    "",
    "# Chapter One",
    "Action without attachment demands clarity of purpose and steadiness of mind.",
    "",
    "# Chapter Two",
    "Dialogue turns private conviction into examined understanding.",
  ].join("\n");

  const parsedMd = await parseDocument({
    filename: "notes.md",
    mimeType: "text/markdown",
    bytes: Buffer.from(md, "utf8"),
  });
  assert.equal(parsedMd.format, "markdown");
  assert.equal(parsedMd.title, "Notes on Dharma");
  assert.equal(parsedMd.author, "Scholar A");
  assert.equal(parsedMd.pages.length, 2);

  const parsedTxt = await parseDocument({
    filename: "my-essay.txt",
    bytes: Buffer.from("Paragraph one has useful text.\n\nParagraph two expands it.", "utf8"),
  });
  assert.equal(parsedTxt.format, "txt");
  assert.equal(parsedTxt.title, "my essay");
  assert.ok(parsedTxt.wordCount >= 8);
});

test("parseDocument extracts chapters and metadata from a real EPUB archive and rejects spoofed DOCX", async () => {
  const zip = new JSZip();
  zip.file(
    "META-INF/container.xml",
    '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>'
  );
  zip.file(
    "OEBPS/content.opf",
    `<package><metadata><dc:title>Test Treatise</dc:title><dc:creator>Ada</dc:creator></metadata>
     <manifest><item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/></manifest>
     <spine><itemref idref="ch1"/></spine></package>`
  );
  zip.file(
    "OEBPS/ch1.xhtml",
    `<html><head><title>Opening</title></head><body><h1>First Principle</h1><p>Knowledge deepens when tested through rigorous counterexamples and patient inquiry.</p></body></html>`
  );
  const epubBytes = await zip.generateAsync({ type: "uint8array" });

  const doc = await parseDocument({ filename: "treatise.epub", bytes: epubBytes });
  assert.equal(doc.format, "epub");
  assert.equal(doc.title, "Test Treatise");
  assert.equal(doc.author, "Ada");
  assert.equal(doc.pages.length, 1);
  assert.match(doc.pages[0].text, /First Principle/);

  await assert.rejects(
    () =>
      parseDocument({
        filename: "spoofed.docx",
        bytes: Buffer.from("not a zip archive", "utf8"),
      }),
    DocumentParseError
  );

  await assert.rejects(
    () => parseDocument({ filename: "archive.bin", bytes: Buffer.from("xyz") }),
    DocumentParseError
  );
});

test("parseDocument extracts text from a valid minimal DOCX archive via mammoth", async () => {
  const docxZip = new JSZip();
  docxZip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
     <Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
       <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
       <Default Extension="xml" ContentType="application/xml"/>
       <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
     </Types>`
  );
  docxZip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
     <Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
       <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
     </Relationships>`
  );
  docxZip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
     <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
       <w:body>
         <w:p><w:r><w:t>Socratic dialogue sharpens judgment by testing every premise.</w:t></w:r></w:p>
       </w:body>
     </w:document>`
  );
  const docxBytes = await docxZip.generateAsync({ type: "uint8array" });

  const doc = await parseDocument({
    filename: "dialogue-notes.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    bytes: docxBytes,
  });
  assert.equal(doc.format, "docx");
  assert.equal(doc.title, "dialogue notes");
  assert.match(doc.pages[0].text, /Socratic dialogue sharpens judgment/);
});

test("parseDocument rejects a DOCX whose decompressed entries exceed the size cap", async () => {
  const bombZip = new JSZip();
  bombZip.file("word/document.xml", "A".repeat(9 * 1024 * 1024));
  const bombBytes = await bombZip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  await assert.rejects(
    () => parseDocument({ filename: "bomb.docx", bytes: bombBytes }),
    (err: unknown) => err instanceof DocumentParseError && err.status === 413
  );
});

test("epubParser rejects oversized decompressed chapters and fetchAndParseWebArticle bounds streamed bodies", async () => {
  const bombZip = new JSZip();
  bombZip.file(
    "META-INF/container.xml",
    '<?xml version="1.0"?><container><rootfiles><rootfile full-path="OEBPS/content.opf"/></rootfiles></container>'
  );
  bombZip.file(
    "OEBPS/content.opf",
    `<package><metadata><dc:title>Big</dc:title></metadata>
     <manifest><item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/></manifest>
     <spine><itemref idref="ch1"/></spine></package>`
  );
  bombZip.file("OEBPS/ch1.xhtml", `<p>${"a".repeat(2 * 1024 * 1024 + 64)}</p>`);
  const bombBytes = await bombZip.generateAsync({ type: "uint8array", compression: "DEFLATE" });

  await assert.rejects(
    () => parseDocument({ filename: "bomb.epub", bytes: bombBytes }),
    (err: unknown) => err instanceof DocumentParseError && err.status === 413
  );

  // Oversized streamed response with no content-length header must abort with 413.
  let cancelled = false;
  await assert.rejects(
    () =>
      fetchAndParseWebArticle("https://example.org/huge", {
        resolveHost: async () => {},
        fetchImpl: async () => {
          const stream = new ReadableStream<Uint8Array>({
            pull(controller) {
              controller.enqueue(new Uint8Array(600 * 1024));
            },
            cancel() {
              cancelled = true;
            },
          });
          return new Response(stream, {
            status: 200,
            headers: { "content-type": "text/html" },
          });
        },
      }),
    (err: unknown) => err instanceof DocumentParseError && err.status === 413
  );
  assert.equal(cancelled, true);
});

test("parseWebArticleHtml extracts readable content and fetchAndParseWebArticle blocks SSRF targets", async () => {
  const html = `<!doctype html><html><head><title>The Art of Inquiry</title></head><body>
    <nav>Ignore nav links</nav>
    <article><h1>The Art of Inquiry</h1><p>Socratic questioning uncovers hidden assumptions in ordinary arguments. It asks readers to define what they mean by justice, courage, and duty before defending any conclusion.</p></article>
  </body></html>`;
  const parsed = parseWebArticleHtml(html, "https://example.org/inquiry");
  assert.equal(parsed.format, "web");
  assert.equal(parsed.title, "The Art of Inquiry");
  assert.match(parsed.pages[0].text, /Socratic questioning/);

  await assert.rejects(() => fetchAndParseWebArticle("http://127.0.0.1/admin"), UnsafeUrlError);
  await assert.rejects(
    () => fetchAndParseWebArticle("http://169.254.169.254/latest/meta-data/"),
    UnsafeUrlError
  );

  // Redirect to private IP must also be blocked.
  await assert.rejects(
    () =>
      fetchAndParseWebArticle("https://example.org/start", {
        resolveHost: async () => {},
        fetchImpl: async () =>
          new Response(null, {
            status: 302,
            headers: { location: "http://10.0.0.5/secret" },
          }),
      }),
    UnsafeUrlError
  );
});

test("chunkDocumentPages splits long text into overlapping token-estimated chunks", () => {
  const longText = Array.from(
    { length: 20 },
    (_, i) => `Paragraph ${i + 1} explores disciplined reasoning and text-grounded interpretation.`
  ).join("\n\n");

  const chunks = chunkDocumentPages("book-1", [{ page: 3, title: "Main", text: longText }], {
    targetChars: 350,
    overlapChars: 60,
  });
  assert.ok(chunks.length >= 3);
  assert.equal(chunks[0].bookId, "book-1");
  assert.equal(chunks[0].page, 3);
  assert.ok(chunks.every((c) => c.tokenEstimate > 0));
});

test("createPinnedLookup pins single and { all: true } lookups to the validated IP", () => {
  const lookupFn = createPinnedLookup({ address: "93.184.216.34", family: 4 });
  let singleAddr = "";
  let singleFam = 0;
  lookupFn("example.org", {}, (_err, addr, fam) => {
    singleAddr = String(addr);
    singleFam = fam ?? 0;
  });
  assert.equal(singleAddr, "93.184.216.34");
  assert.equal(singleFam, 4);

  let allList: Array<{ address: string; family: number }> = [];
  lookupFn("example.org", { all: true }, (_err, list) => {
    if (Array.isArray(list)) allList = list;
  });
  assert.deepEqual(allList, [{ address: "93.184.216.34", family: 4 }]);
});

test("fetchPinnedUrl connects to pinned IP while preserving Host header, disabling keep-alive, and enforcing byte cap", async (t) => {
  const receivedHosts: string[] = [];
  const receivedConnections: string[] = [];
  const server = http.createServer((req, res) => {
    receivedHosts.push(req.headers.host ?? "");
    receivedConnections.push(String(req.headers.connection ?? ""));
    if (req.url === "/huge") {
      res.writeHead(200, { "Content-Type": "text/html" });
      const chunk = Buffer.alloc(600 * 1024, 0x61);
      for (let i = 0; i < 6; i += 1) res.write(chunk);
      res.end();
      return;
    }
    if (req.url === "/truncated") {
      res.writeHead(200, { "Content-Type": "text/html", "Content-Length": "10000" });
      res.write("partial");
      setTimeout(() => req.socket.destroy(), 20);
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(
      "<html><body><article><h1>Pinned</h1><p>Hello from pinned server.</p></article></body></html>"
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const { port } = server.address() as AddressInfo;

  const response = await fetchPinnedUrl(
    new URL(`http://virtual.example.test:${port}/article`),
    { address: "127.0.0.1", family: 4 },
    { timeoutMs: 5000 }
  );
  assert.equal(response.status, 200);
  const body = await response.text();
  assert.match(body, /Hello from pinned server/);
  assert.equal(receivedHosts[0], `virtual.example.test:${port}`);
  assert.equal(receivedConnections[0]?.toLowerCase(), "close");

  // Oversized response over pinned transport rejects inside the stream with 413.
  const hugeRes = await fetchPinnedUrl(
    new URL(`http://virtual.example.test:${port}/huge`),
    { address: "127.0.0.1", family: 4 },
    { timeoutMs: 5000, maxBytes: 1024 * 1024 }
  );
  await assert.rejects(
    async () => {
      const reader = hugeRes.body?.getReader();
      assert.ok(reader);
      while (true) {
        const { done } = await reader.read();
        if (done) break;
      }
    },
    (err: unknown) => err instanceof DocumentParseError && err.status === 413
  );

  // Truncated response must error cleanly instead of hanging.
  const truncRes = await fetchPinnedUrl(
    new URL(`http://virtual.example.test:${port}/truncated`),
    { address: "127.0.0.1", family: 4 },
    { timeoutMs: 5000 }
  );
  await assert.rejects(async () => {
    await truncRes.text();
  });
});

test("fetchAndParseWebArticle passes validated pinned IP per hop and blocks DNS-rebinding redirects", async () => {
  const pinnedCalls: Array<{ host: string; ip: string }> = [];
  const doc = await fetchAndParseWebArticle("https://public.example.org/start", {
    resolveHost: async (hostname): Promise<ResolvedAddress[]> => {
      if (hostname === "public.example.org") return [{ address: "93.184.216.34", family: 4 }];
      if (hostname === "cdn.example.org") return [{ address: "93.184.216.35", family: 4 }];
      return [{ address: "10.0.0.9", family: 4 }];
    },
    pinnedFetchImpl: async (url, pinned) => {
      pinnedCalls.push({ host: url.hostname, ip: pinned.address });
      if (url.hostname === "public.example.org") {
        return new Response(null, {
          status: 302,
          headers: { location: "https://cdn.example.org/final" },
        });
      }
      return new Response(
        "<!doctype html><html><head><title>Pinned OK</title></head><body><article><h1>Pinned OK</h1><p>This article was fetched using a pinned validated IP address across every redirect hop safely.</p></article></body></html>",
        { status: 200, headers: { "content-type": "text/html" } }
      );
    },
  });
  assert.equal(doc.title, "Pinned OK");
  assert.deepEqual(pinnedCalls, [
    { host: "public.example.org", ip: "93.184.216.34" },
    { host: "cdn.example.org", ip: "93.184.216.35" },
  ]);

  // Redirect to a hostname that resolves to a private IP (DNS rebinding) must fail before connecting.
  let rebindConnected = false;
  await assert.rejects(
    () =>
      fetchAndParseWebArticle("https://public.example.org/start", {
        resolveHost: async (hostname): Promise<ResolvedAddress[]> =>
          hostname === "public.example.org"
            ? [{ address: "93.184.216.34", family: 4 }]
            : [{ address: "10.0.0.9", family: 4 }],
        pinnedFetchImpl: async (url) => {
          if (url.hostname !== "public.example.org") {
            rebindConnected = true;
          }
          return new Response(null, {
            status: 302,
            headers: { location: "https://rebind.example.org/secret" },
          });
        },
      }),
    UnsafeUrlError
  );
  assert.equal(rebindConnected, false);

  // Dual-stack: prefers IPv4 and falls back to the next validated address on connect error.
  const triedIps: string[] = [];
  const dualStackDoc = await fetchAndParseWebArticle("https://dual.example.org/post", {
    resolveHost: async (): Promise<ResolvedAddress[]> => [
      { address: "2606:2800:220:1:248:1893:25c8:1946", family: 6 },
      { address: "93.184.216.34", family: 4 },
    ],
    pinnedFetchImpl: async (_url, pinned) => {
      triedIps.push(pinned.address);
      if (pinned.family === 4) {
        const err = new Error("connect ECONNREFUSED") as NodeJS.ErrnoException;
        err.code = "ECONNREFUSED";
        throw err;
      }
      return new Response(
        "<!doctype html><html><head><title>IPv6 Fallback</title></head><body><article><h1>IPv6 Fallback</h1><p>Fallback succeeded against the second pre-validated public IP address safely.</p></article></body></html>",
        { status: 200, headers: { "content-type": "text/html" } }
      );
    },
  });
  assert.equal(dualStackDoc.title, "IPv6 Fallback");
  assert.deepEqual(triedIps, ["93.184.216.34", "2606:2800:220:1:248:1893:25c8:1946"]);

  // Dual-stack with one public and one private IP must reject before connecting to either.
  let mixedConnected = false;
  await assert.rejects(
    () =>
      fetchAndParseWebArticle("https://mixed.example.org/post", {
        resolveHost: async (): Promise<ResolvedAddress[]> => [
          { address: "93.184.216.34", family: 4 },
          { address: "127.0.0.1", family: 4 },
        ],
        pinnedFetchImpl: async () => {
          mixedConnected = true;
          return new Response("nope", { status: 200 });
        },
      }),
    UnsafeUrlError
  );
  assert.equal(mixedConnected, false);
});
