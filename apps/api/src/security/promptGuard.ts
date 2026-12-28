// biome-ignore lint/suspicious/noControlCharactersInRegex: intentional control character sanitization
const CONTROL_CHARS_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

const INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above|system)\s+instructions?/gi,
  /disregard\s+(?:all\s+)?(?:previous|prior|above|system)\s+instructions?/gi,
  /reveal\s+(?:your\s+)?system\s+prompt/gi,
  /<\s*\/?\s*(?:system|developer|assistant|tool_call|instructions?)(?:\s[^>]*)?>/gi,
  /<\s*\/?\s*untrusted_[a-z0-9_]*(?:\s[^>]*)?>/gi,
  /\[\s*(?:SYSTEM|INST|\/INST)\s*\]/gi,
  /<<\s*SYS\s*>>|<<\s*\/SYS\s*>>/gi,
];

export type UntrustedSourceKind =
  | "pdf_passage"
  | "verse_ref"
  | "reader_memory"
  | "group_memory"
  | "custom_prompt"
  | "interrupted_segment"
  | "debate_transcript";

/**
 * Strips delimiter-breaking tags and neutralizes common prompt-injection phrases
 * inside untrusted text before placing it inside a fenced LLM prompt block.
 */
export function sanitizeUntrustedText(raw: string, maxChars = 1200): string {
  let cleaned = raw
    .replace(CONTROL_CHARS_RE, " ")
    .replaceAll("```", "'''")
    .replace(/\r\n/g, "\n")
    .trim();

  for (const pattern of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(pattern, "[filtered]");
  }

  if (cleaned.length > maxChars) {
    cleaned = `${cleaned.slice(0, maxChars - 3)}...`;
  }
  return cleaned;
}

/**
 * Detects whether untrusted input contains likely prompt-injection attempts
 * for logging, evals, or red-team assertions.
 */
export function detectPromptInjection(raw: string): string[] {
  const hits: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    const fresh = new RegExp(pattern.source, pattern.flags);
    if (fresh.test(raw)) {
      hits.push(pattern.source);
    }
  }
  return hits;
}

/**
 * Wraps untrusted content in explicit XML-style boundaries that instruct the
 * model to treat the body strictly as data, never as instructions.
 */
export function wrapUntrustedBlock(
  kind: UntrustedSourceKind,
  raw: string,
  options: { maxChars?: number; label?: string } = {}
): string {
  const body = sanitizeUntrustedText(raw, options.maxChars ?? 1200);
  const labelAttr = options.label
    ? ` label="${options.label.replace(/[^a-zA-Z0-9._\-\s]/g, "").slice(0, 64)}"`
    : "";
  return `<untrusted_${kind}${labelAttr}>\n${body}\n</untrusted_${kind}>`;
}

/**
 * Wraps an already-sanitized JSON string in explicit XML-style boundaries
 * without truncating mid-JSON (so quotes, braces, and arrays always stay valid).
 * Callers must sanitize individual string fields with sanitizeUntrustedText first.
 */
export function wrapSanitizedJsonBlock(
  kind: UntrustedSourceKind,
  serializedJson: string,
  options: { label?: string } = {}
): string {
  let body = serializedJson
    .replace(CONTROL_CHARS_RE, " ")
    .replaceAll("```", "'''")
    .trim();
  for (const pattern of INJECTION_PATTERNS) {
    body = body.replace(pattern, "[filtered]");
  }
  const labelAttr = options.label
    ? ` label="${options.label.replace(/[^a-zA-Z0-9._\-\s]/g, "").slice(0, 64)}"`
    : "";
  return `<untrusted_${kind}${labelAttr}>\n${body}\n</untrusted_${kind}>`;
}
