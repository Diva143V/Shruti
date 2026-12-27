export type SupportedDocumentFormat = "docx" | "epub" | "markdown" | "txt" | "web";

export interface ParsedDocumentPage {
  page: number;
  title?: string;
  text: string;
}

export interface ParsedDocument {
  format: SupportedDocumentFormat;
  title: string;
  author: string;
  sourceUrl?: string;
  pages: ParsedDocumentPage[];
  wordCount: number;
  metadata?: Record<string, string>;
}

export interface DocumentChunk {
  id: string;
  bookId: string;
  page: number;
  sectionTitle?: string;
  text: string;
  tokenEstimate: number;
  charOffset: number;
}

export interface DocumentParserInput {
  filename?: string;
  bytes: Uint8Array;
  mimeType?: string;
}

export interface DocumentParser {
  readonly format: SupportedDocumentFormat;
  canHandle(input: DocumentParserInput): boolean;
  parse(input: DocumentParserInput): Promise<ParsedDocument>;
}

export class DocumentParseError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
    this.name = "DocumentParseError";
  }
}
