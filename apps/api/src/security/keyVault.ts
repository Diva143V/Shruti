import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const ENVELOPE_PREFIX = "v1";
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;

export class KeyVaultError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "KeyVaultError";
  }
}

export interface KeyVault {
  readonly ephemeral: boolean;
  encrypt(plaintext: string): string;
  decrypt(envelope: string): string;
}

function deriveKeyMaterial(rawMasterKey: string): Buffer {
  const trimmed = rawMasterKey.trim();
  // Accept raw 32-byte hex or base64 directly; otherwise deterministically hash via SHA-256.
  if (/^[a-fA-F0-9]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, "hex");
  }
  const maybeBase64 = Buffer.from(trimmed, "base64");
  if (maybeBase64.length === 32 && maybeBase64.toString("base64") === trimmed) {
    return maybeBase64;
  }
  return createHash("sha256").update(trimmed, "utf8").digest();
}

export function createKeyVault(options: { masterKey?: string; env?: NodeJS.ProcessEnv } = {}): KeyVault {
  const env = options.env ?? process.env;
  const configured = options.masterKey ?? env.ENCRYPTION_MASTER_KEY?.trim() ?? "";
  const ephemeral = configured.length === 0;
  const key = ephemeral ? randomBytes(32) : deriveKeyMaterial(configured);

  return {
    ephemeral,
    encrypt(plaintext: string): string {
      if (!plaintext) {
        throw new KeyVaultError("Cannot encrypt empty secret.");
      }
      const iv = randomBytes(IV_LENGTH_BYTES);
      const cipher = createCipheriv("aes-256-gcm", key, iv, {
        authTagLength: AUTH_TAG_LENGTH_BYTES,
      });
      const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      const tag = cipher.getAuthTag();
      return `${ENVELOPE_PREFIX}:${iv.toString("base64url")}:${tag.toString("base64url")}:${ciphertext.toString("base64url")}`;
    },
    decrypt(envelope: string): string {
      const parts = envelope.split(":");
      if (parts.length !== 4 || parts[0] !== ENVELOPE_PREFIX) {
        throw new KeyVaultError("Invalid encrypted secret envelope.");
      }
      if (!parts[3]) {
        throw new KeyVaultError("Malformed encrypted secret envelope.");
      }
      const iv = Buffer.from(parts[1], "base64url");
      const tag = Buffer.from(parts[2], "base64url");
      const ciphertext = Buffer.from(parts[3], "base64url");
      if (
        iv.length !== IV_LENGTH_BYTES ||
        tag.length !== AUTH_TAG_LENGTH_BYTES ||
        ciphertext.length === 0 ||
        iv.toString("base64url") !== parts[1] ||
        tag.toString("base64url") !== parts[2] ||
        ciphertext.toString("base64url") !== parts[3]
      ) {
        throw new KeyVaultError("Malformed encrypted secret envelope.");
      }
      try {
        const decipher = createDecipheriv("aes-256-gcm", key, iv, {
          authTagLength: AUTH_TAG_LENGTH_BYTES,
        });
        decipher.setAuthTag(tag);
        return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
      } catch {
        throw new KeyVaultError("Unable to decrypt secret envelope.");
      }
    },
  };
}
