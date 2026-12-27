import assert from "node:assert/strict";
import test from "node:test";
import { buildOpenApiSpec } from "./openapi.js";

test("OpenAPI 3.1 spec covers core Shruti route groups and security schemes", () => {
  const spec = buildOpenApiSpec();
  assert.equal(spec.openapi, "3.1.0");
  assert.equal(spec.info.version, "2.0.0");

  const requiredPaths = [
    "/api/health",
    "/api/health/ready",
    "/api/metrics",
    "/api/openapi.json",
    "/api/auth/login",
    "/api/books",
    "/api/books/upload",
    "/api/debate",
    "/api/digest",
    "/api/recap",
    "/api/voice/options",
    "/api/voice/preview",
    "/api/voice/speak",
    "/api/translate",
    "/api/journal",
    "/api/memory/retain",
    "/api/groups/nominate",
    "/api/settings/sarvam-key",
  ];
  for (const path of requiredPaths) {
    assert.ok(path in spec.paths, `OpenAPI spec missing ${path}`);
  }
  assert.ok("sessionCookie" in spec.components.securitySchemes);
  assert.ok("metricsBearer" in spec.components.securitySchemes);
});
