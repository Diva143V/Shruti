import assert from "node:assert/strict";
import test from "node:test";
import { createKeyVault, KeyVaultError } from "./keyVault.js";

test("KeyVault encrypts with AES-256-GCM v1 envelopes and round-trips cleanly", () => {
  const vault = createKeyVault({ masterKey: "a".repeat(64) });
  assert.equal(vault.ephemeral, false);

  const secret = "sk_sarvam_super_secret_1234567890";
  const env1 = vault.encrypt(secret);
  const env2 = vault.encrypt(secret);

  assert.match(env1, /^v1:[^:]+:[^:]+:[^:]+$/);
  assert.notEqual(env1, env2, "fresh IV should produce unique ciphertext per call");
  assert.equal(env1.includes(secret), false, "envelope must not contain plaintext");
  assert.equal(vault.decrypt(env1), secret);
  assert.equal(vault.decrypt(env2), secret);
});

test("KeyVault rejects tampering, wrong keys, empty inputs, and malformed envelopes", () => {
  const vaultA = createKeyVault({ masterKey: "master-key-alpha" });
  const vaultB = createKeyVault({ masterKey: "master-key-beta" });
  const envelope = vaultA.encrypt("secret-value-xyz");

  assert.throws(() => vaultB.decrypt(envelope), KeyVaultError);
  assert.throws(() => vaultA.encrypt(""), KeyVaultError);
  assert.throws(() => vaultA.decrypt("plaintext"), KeyVaultError);
  assert.throws(() => vaultA.decrypt("v2:a:b:c"), KeyVaultError);

  const parts = envelope.split(":");
  // 1) Flip a guaranteed data bit in the first character of the ciphertext.
  const firstChar = parts[3][0];
  const tamperedData = [...parts];
  tamperedData[3] = (firstChar === "A" ? "B" : "A") + parts[3].slice(1);
  assert.throws(() => vaultA.decrypt(tamperedData.join(":")), KeyVaultError);

  // 2) Flip the unused trailing padding bit of a 16-byte ciphertext (22 base64url chars).
  const fixedSecret = "secret-value-xyz";
  const fixedEnv = vaultA.encrypt(fixedSecret);
  const fixedParts = fixedEnv.split(":");
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const lastIdx = alphabet.indexOf(fixedParts[3].slice(-1));
  const flippedPadChar = alphabet[lastIdx ^ 1];
  const tamperedPad = [...fixedParts];
  tamperedPad[3] = fixedParts[3].slice(0, -1) + flippedPadChar;
  assert.throws(() => vaultA.decrypt(tamperedPad.join(":")), KeyVaultError);

  // 3) Reject non-base64url characters and empty ciphertext.
  const invalidChars = [...fixedParts];
  invalidChars[3] = `${fixedParts[3]}!`;
  assert.throws(() => vaultA.decrypt(invalidChars.join(":")), KeyVaultError);
  const emptyCipher = [...fixedParts];
  emptyCipher[3] = "";
  assert.throws(() => vaultA.decrypt(emptyCipher.join(":")), KeyVaultError);
});

test("KeyVault uses ephemeral random key when ENCRYPTION_MASTER_KEY is unset", () => {
  const v1 = createKeyVault({ env: {} });
  const v2 = createKeyVault({ env: {} });
  assert.equal(v1.ephemeral, true);
  assert.equal(v2.ephemeral, true);
  const env = v1.encrypt("ephemeral-secret-key");
  assert.equal(v1.decrypt(env), "ephemeral-secret-key");
  assert.throws(() => v2.decrypt(env), KeyVaultError);
});
