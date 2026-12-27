import { chunkDocumentPages } from "./chunking.js";
import {
  createPinnedLookup,
  docxParser,
  epubParser,
  fetchAndParseWebArticle,
  fetchPinnedUrl,
  markdownParser,
  parseWebArticleHtml,
  resolvePublicAddresses,
  textParser,
} from "./parsers.js";
import {
  type DocumentChunk,
  DocumentParseError,
  type DocumentParser,
  type DocumentParserInput,
  type ParsedDocument,
} from "./types.js";

const PARSERS: readonly DocumentParser[] = [docxParser, epubParser, markdownParser, textParser];

export async function parseDocument(input: DocumentParserInput): Promise<ParsedDocument> {
  const parser = PARSERS.find((candidate) => candidate.canHandle(input));
  if (!parser) {
    throw new DocumentParseError(
      "Unsupported document format. Supported: DOCX, EPUB, Markdown (.md), TXT, or Web URL.",
      415
    );
  }
  return parser.parse(input);
}

export async function parseAndChunkDocument(
  bookId: string,
  input: DocumentParserInput
): Promise<{ document: ParsedDocument; chunks: DocumentChunk[] }> {
  const document = await parseDocument(input);
  const chunks = chunkDocumentPages(bookId, document.pages);
  return { document, chunks };
}

export type { PinnedFetchOptions, ResolvedAddress } from "./parsers.js";
export type {
  DocumentChunk,
  DocumentParser,
  DocumentParserInput,
  ParsedDocument,
  ParsedDocumentPage,
  SupportedDocumentFormat,
} from "./types.js";
export {
  chunkDocumentPages,
  createPinnedLookup,
  DocumentParseError,
  docxParser,
  epubParser,
  fetchAndParseWebArticle,
  fetchPinnedUrl,
  markdownParser,
  parseWebArticleHtml,
  resolvePublicAddresses,
  textParser,
};
