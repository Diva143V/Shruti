import assert from "node:assert/strict";
import test from "node:test";
import { assertSafeExternalUrl, isPrivateOrReservedIp, isSafeExternalUrl, UnsafeUrlError } from "./urlGuard.js";

test("urlGuard allows valid public https and http URLs", () => {
  const httpsUrl = assertSafeExternalUrl("https://arxiv.org/abs/2401.00001");
  assert.equal(httpsUrl.hostname, "arxiv.org");
  assert.equal(isSafeExternalUrl("http://example.com/essay"), true);
  assert.equal(isSafeExternalUrl("http://example.com/essay", { allowHttp: false }), false);
  assert.equal(
    isSafeExternalUrl("https://arxiv.org/pdf/2401.00001", { allowedHosts: ["arxiv.org"] }),
    true
  );
  assert.equal(
    isSafeExternalUrl("https://evil.example/pdf", { allowedHosts: ["arxiv.org"] }),
    false
  );
});

test("urlGuard blocks SSRF targets including RFC1918, loopback, metadata, obfuscated IPv4, and IPv6 private hosts", () => {
  const blocked = [
    "file:///etc/passwd",
    "ftp://example.com/book.pdf",
    "javascript:alert(1)",
    "https://user:pass@example.com/secret",
    "http://localhost:8080/api",
    "http://app.localhost/admin",
    "http://metadata.google.internal/computeMetadata/v1/",
    "http://printer.local/",
    "http://127.0.0.1/internal",
    "http://127.0.0.2:3000/",
    "http://10.0.0.1/",
    "http://172.16.0.5/",
    "http://192.168.1.1/",
    "http://169.254.169.254/latest/meta-data/",
    "http://100.64.0.1/",
    "http://0.0.0.0/",
    "http://2130706433/",
    "http://0x7f000001/",
    "http://0177.0.0.1/",
    "http://[::1]/",
    "http://[::]/",
    "http://[fc00::1]/",
    "http://[fd12:3456::1]/",
    "http://[fe80::1]/",
    "http://[::ffff:127.0.0.1]/",
    "http://[::ffff:169.254.169.254]/",
    "http://[::ffff:7f00:1]/",
  ];

  for (const url of blocked) {
    assert.throws(() => assertSafeExternalUrl(url), UnsafeUrlError, `Expected SSRF block for: ${url}`);
  }
});

test("isPrivateOrReservedIp correctly classifies public vs private IPs", () => {
  assert.equal(isPrivateOrReservedIp("93.184.216.34"), false);
  assert.equal(isPrivateOrReservedIp("2606:2800:220:1:248:1893:25c8:1946"), false);
  assert.equal(isPrivateOrReservedIp("127.0.0.1"), true);
  assert.equal(isPrivateOrReservedIp("10.1.2.3"), true);
  assert.equal(isPrivateOrReservedIp("172.20.0.1"), true);
  assert.equal(isPrivateOrReservedIp("192.168.0.10"), true);
  assert.equal(isPrivateOrReservedIp("169.254.169.254"), true);
  assert.equal(isPrivateOrReservedIp("::1"), true);
  assert.equal(isPrivateOrReservedIp("fe80::1%eth0"), true);
  assert.equal(isPrivateOrReservedIp("fd00::1"), true);

  // Expanded / non-canonical / tunneling IPv6 bypass regressions
  const ipv6Bypasses = [
    "0:0:0:0:0:ffff:127.0.0.1",
    "0:0:0:0:0:ffff:7f00:1",
    "0000:0000:0000:0000:0000:ffff:a9fe:a9fe",
    "0::1",
    "0::0",
    "0064:ff9b::127.0.0.1",
    "64:ff9b:1::",
    "2002:7f00:0001::",
    "2002:a9fe:a9fe::",
    "::ffff:0:127.0.0.1",
    "2001:0000::1",
    "100::1",
  ];
  for (const ip of ipv6Bypasses) {
    assert.equal(isPrivateOrReservedIp(ip), true, `Expected IPv6 block for: ${ip}`);
  }
  // 6to4 wrapping a public IPv4 remains allowed
  assert.equal(isPrivateOrReservedIp("2002:5db8:d822::1"), false);
});
