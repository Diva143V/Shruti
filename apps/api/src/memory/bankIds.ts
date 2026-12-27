import { createHash, createHmac, randomBytes } from "node:crypto";
import { books } from "../books.js";
import { GroupMemoryError } from "./errors.js";

const GROUP_BANK_PREFIX = "book-tale-grp-";
// Unambiguous Crockford-like alphabet (no 0/O/1/I) giving 5 bits per character.
const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const MIN_STRONG_INVITE_CHARS = 12;
export const DEFAULT_INVITE_CHARS = 16;

/**
 * Generates a high-entropy cryptographic invite code (>= 12 chars, default 16 chars = 80 bits),
 * formatted in hyphenated 4-character groups for readability.
 */
export function generateGroupInviteCode(charCount = DEFAULT_INVITE_CHARS): string {
  const length = Math.max(MIN_STRONG_INVITE_CHARS, Math.min(32, Math.floor(charCount)));
  const raw = randomBytes(length);
  let chars = "";
  for (let i = 0; i < length; i += 1) {
    // 32-char alphabet divides 256 evenly — zero modulo bias.
    chars += INVITE_ALPHABET[raw[i] & 0x1f];
  }
  const groups: string[] = [];
  for (let i = 0; i < chars.length; i += 4) {
    groups.push(chars.slice(i, i + 4));
  }
  return groups.join("-");
}

/**
 * Returns true if an invite code has at least 12 alphanumeric characters
 * (ignoring hyphens and whitespace). Legacy short codes remain hashable via
 * `deriveGroupHash` for backward compatibility.
 */
export function isStrongInviteCode(inviteCode: string): boolean {
  const stripped = inviteCode.trim().replace(/[-\s]+/g, "");
  return stripped.length >= MIN_STRONG_INVITE_CHARS && /^[a-z0-9]+$/i.test(stripped);
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function isCuratedBookId(bookId: string): boolean {
  return books.some((book) => book.id === bookId);
}

export function deriveBankId(owner: string): string {
  const normalized = owner.trim();
  if (!normalized) {
    throw new Error("Owner identifier is required to derive a memory bank ID.");
  }
  return `book-tale-${sha256Hex(normalized).slice(0, 24)}`;
}

export function deriveGroupHash(inviteCode: string): string {
  const normalized = inviteCode.trim().toLowerCase();
  if (normalized.length < 4) {
    throw new GroupMemoryError("A group invite code is required.", 400);
  }
  if (normalized.length > 128) {
    throw new GroupMemoryError("Group invite code is too long.", 400);
  }
  const secret = process.env.GROUP_HASH_SECRET?.trim();
  const digest = secret
    ? createHmac("sha256", secret).update(normalized).digest("hex")
    : sha256Hex(normalized);
  return digest.slice(0, 16);
}

export function deriveGroupBankId(inviteCode: string, bookId: string): string {
  if (!isCuratedBookId(bookId)) {
    throw new GroupMemoryError(
      "Group memory is available only for curated library books, not uploaded PDFs.",
      400
    );
  }
  return `${GROUP_BANK_PREFIX}${deriveGroupHash(inviteCode)}-${bookId}`;
}

export function parseGroupBankId(bankId: string): { groupKey: string; bookId: string } | undefined {
  if (!bankId.startsWith(GROUP_BANK_PREFIX)) return undefined;
  const rest = bankId.slice(GROUP_BANK_PREFIX.length);
  const sep = rest.indexOf("-");
  if (sep <= 0) return undefined;
  const groupKey = rest.slice(0, sep);
  const bookId = rest.slice(sep + 1);
  if (!/^[a-f0-9]{16}$/.test(groupKey) || !bookId) return undefined;
  return { groupKey, bookId };
}
