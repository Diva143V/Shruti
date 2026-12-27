import { isIP } from "node:net";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
]);

const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa"];

export class UnsafeUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnsafeUrlError";
  }
}

function parseIpv4Octets(ip: string): [number, number, number, number] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    if (part.length > 1 && part.startsWith("0")) return null;
    const value = Number.parseInt(part, 10);
    if (value < 0 || value > 255) return null;
    nums.push(value);
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

function isBlockedIpv4(octets: [number, number, number, number]): boolean {
  const [a, b] = octets;
  if (a === 0) return true; // 0.0.0.0/8 ("this host")
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 192 && b === 0 && octets[2] === 2) return true; // TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking 198.18.0.0/15
  if (a === 198 && b === 51 && octets[2] === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && octets[2] === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function expandIpv6Hextets(raw: string): number[] | null {
  let ip = raw;
  const lastColon = ip.lastIndexOf(":");
  if (lastColon !== -1 && ip.slice(lastColon + 1).includes(".")) {
    const ipv4 = parseIpv4Octets(ip.slice(lastColon + 1));
    if (!ipv4) return null;
    const hi = ((ipv4[0] << 8) | ipv4[1]).toString(16);
    const lo = ((ipv4[2] << 8) | ipv4[3]).toString(16);
    ip = `${ip.slice(0, lastColon)}:${hi}:${lo}`;
  }

  const halves = ip.split("::");
  if (halves.length > 2) return null;

  const parseGroups = (segment: string): number[] | null => {
    if (!segment) return [];
    const parts = segment.split(":");
    const out: number[] = [];
    for (const part of parts) {
      if (!/^[0-9a-f]{1,4}$/i.test(part)) return null;
      out.push(Number.parseInt(part, 16));
    }
    return out;
  };

  if (halves.length === 1) {
    const groups = parseGroups(halves[0]);
    return groups && groups.length === 8 ? groups : null;
  }

  const left = parseGroups(halves[0]);
  const right = parseGroups(halves[1]);
  if (!left || !right) return null;
  const missing = 8 - left.length - right.length;
  if (missing < 1) return null;
  return [...left, ...Array<number>(missing).fill(0), ...right];
}

function hextetsToIpv4(hi: number, lo: number): [number, number, number, number] {
  return [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff];
}

/**
 * Returns true if an IPv4 or IPv6 literal belongs to loopback, private (RFC1918/ULA),
 * link-local, metadata, multicast, or otherwise non-public address space.
 */
export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = rawIp.trim().replace(/^\[|\]$/g, "").split("%")[0].toLowerCase();
  const version = isIP(ip);
  if (version === 4) {
    const octets = parseIpv4Octets(ip);
    return octets ? isBlockedIpv4(octets) : true;
  }
  if (version === 6) {
    const h = expandIpv6Hextets(ip);
    if (!h) return true;
    const [h0, h1, h2, h3, h4, h5, h6, h7] = h;
    // :: (unspecified) and ::1 (loopback)
    if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0 && h6 === 0 && (h7 === 0 || h7 === 1)) {
      return true;
    }
    // ::/96 (IPv4-compatible) and ::ffff:0:0/96 (IPv4-mapped)
    if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && (h5 === 0 || h5 === 0xffff)) {
      return isBlockedIpv4(hextetsToIpv4(h6, h7));
    }
    // ::ffff:0:0:0/96 (IPv4-translated)
    if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0xffff && h5 === 0) {
      return isBlockedIpv4(hextetsToIpv4(h6, h7));
    }
    // 64:ff9b::/96 (NAT64 well-known) and 64:ff9b:1::/48 (NAT64 local-use)
    if (h0 === 0x0064 && h1 === 0xff9b && (h2 === 1 || (h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0))) {
      return true;
    }
    // 100::/64 (discard-only)
    if (h0 === 0x0100 && h1 === 0 && h2 === 0 && h3 === 0) return true;
    // 2001:0000::/32 (Teredo) and 2001:0db8::/32 (documentation)
    if (h0 === 0x2001 && (h1 === 0 || h1 === 0x0db8)) return true;
    // 2002::/16 (6to4 embedding IPv4 address in h1:h2)
    if (h0 === 0x2002) {
      return isBlockedIpv4(hextetsToIpv4(h1, h2));
    }
    // fc00::/7 (ULA), fe80::/10 (link-local), fec0::/10 (deprecated site-local), ff00::/8 (multicast)
    if ((h0 & 0xfe00) === 0xfc00) return true;
    if ((h0 & 0xffc0) === 0xfe80) return true;
    if ((h0 & 0xffc0) === 0xfec0) return true;
    if ((h0 & 0xff00) === 0xff00) return true;
    return false;
  }
  return false;
}

function looksLikeObfuscatedIpv4(hostname: string): boolean {
  // Single integer (2130706433), hex (0x7f000001), or octal/hex dotted notations (0177.0.0.1)
  if (/^\d+$/.test(hostname)) return true;
  if (/^0x[0-9a-f]+$/i.test(hostname)) return true;
  const parts = hostname.split(".");
  if (parts.length >= 2 && parts.length <= 4) {
    if (parts.every((part) => /^(?:0x[0-9a-f]+|0[0-7]*|\d+)$/i.test(part))) {
      if (parts.length < 4 || parts.some((part) => /^0x|^0\d/i.test(part))) {
        return true;
      }
    }
  }
  return false;
}

export interface SafeUrlOptions {
  /** Allow plain http:// in addition to https:// (default: true). */
  allowHttp?: boolean;
  /** Optional explicit host allowlist (exact lowercase match). */
  allowedHosts?: readonly string[];
}

/**
 * Validates that a user-supplied URL is safe to fetch server-side (SSRF guard).
 * Note: For actual outbound fetches, also resolve DNS and check every returned IP
 * with `isPrivateOrReservedIp` before connecting to guard against DNS rebinding.
 */
export function assertSafeExternalUrl(rawUrl: string, options: SafeUrlOptions = {}): URL {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    throw new UnsafeUrlError("Provide a valid external URL.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new UnsafeUrlError("Provide a valid external URL.");
  }

  const allowHttp = options.allowHttp ?? true;
  const validProtocols = allowHttp ? new Set(["http:", "https:"]) : new Set(["https:"]);
  if (!validProtocols.has(parsed.protocol)) {
    throw new UnsafeUrlError(
      allowHttp ? "Only http and https URLs are allowed." : "Only https URLs are allowed."
    );
  }

  if (parsed.username || parsed.password) {
    throw new UnsafeUrlError("URLs containing credentials are not allowed.");
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.+$/, "");
  if (!hostname) {
    throw new UnsafeUrlError("Provide a valid hostname.");
  }

  if (BLOCKED_HOSTNAMES.has(hostname) || BLOCKED_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    throw new UnsafeUrlError("Internal or local hostnames are not allowed.");
  }

  const bareHost = hostname.replace(/^\[|\]$/g, "");
  if (isIP(bareHost) !== 0) {
    if (isPrivateOrReservedIp(bareHost)) {
      throw new UnsafeUrlError("Private, loopback, or reserved IP addresses are not allowed.");
    }
  } else if (looksLikeObfuscatedIpv4(bareHost)) {
    throw new UnsafeUrlError("Obfuscated IP address literals are not allowed.");
  }

  if (options.allowedHosts?.length) {
    const normalizedAllow = new Set(options.allowedHosts.map((h) => h.toLowerCase()));
    if (!normalizedAllow.has(hostname)) {
      throw new UnsafeUrlError("This hostname is not permitted.");
    }
  }

  return parsed;
}

export function isSafeExternalUrl(rawUrl: string, options: SafeUrlOptions = {}): boolean {
  try {
    assertSafeExternalUrl(rawUrl, options);
    return true;
  } catch {
    return false;
  }
}
