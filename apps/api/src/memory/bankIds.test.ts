import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_INVITE_CHARS,
  MIN_STRONG_INVITE_CHARS,
  deriveGroupBankId,
  deriveGroupHash,
  generateGroupInviteCode,
  isStrongInviteCode,
} from "./bankIds.js";

test("generateGroupInviteCode produces high-entropy unambiguous 16-char formatted codes", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 50; i += 1) {
    const code = generateGroupInviteCode();
    assert.match(code, /^[A-HJ-NP-Z2-9]{4}(?:-[A-HJ-NP-Z2-9]{4}){3}$/);
    const stripped = code.replaceAll("-", "");
    assert.equal(stripped.length, DEFAULT_INVITE_CHARS);
    assert.ok(stripped.length >= MIN_STRONG_INVITE_CHARS);
    assert.equal(isStrongInviteCode(code), true);
    assert.equal(seen.has(code), false);
    seen.add(code);
  }

  // Enforces minimum length of 12 even if a smaller number is requested.
  const minCode = generateGroupInviteCode(4);
  assert.equal(minCode.replaceAll("-", "").length, MIN_STRONG_INVITE_CHARS);
  assert.equal(isStrongInviteCode(minCode), true);
});

test("legacy short invite codes remain compatible for deriveGroupHash and deriveGroupBankId", () => {
  assert.equal(isStrongInviteCode("club"), false);
  assert.equal(isStrongInviteCode("sunday-club"), false);
  const hash1 = deriveGroupHash("sunday-club");
  const hash2 = deriveGroupHash("  SUNDAY-CLUB  ");
  assert.equal(hash1, hash2);
  assert.match(hash1, /^[a-f0-9]{16}$/);
  assert.equal(deriveGroupBankId("sunday-club", "on-liberty"), `book-tale-grp-${hash1}-on-liberty`);

  // Strong generated codes also derive stable hashes regardless of case/spacing.
  const generated = generateGroupInviteCode();
  assert.equal(deriveGroupHash(generated), deriveGroupHash(generated.toLowerCase()));
});
