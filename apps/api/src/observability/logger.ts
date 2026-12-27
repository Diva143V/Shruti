import { randomBytes } from "node:crypto";
import type express from "express";
import pino, { type DestinationStream } from "pino";
import { pinoHttp } from "pino-http";

export type LogLevel = "debug" | "info" | "warn" | "error";

const REDACTED_KEYS = new Set([
  "authorization",
  "cookie",
  "set-cookie",
  "api-subscription-key",
  "x-api-key",
  "sarvamapikey",
  "apikey",
  "api_key",
  "invitecode",
  "invite_code",
  "groupcode",
  "group_code",
  "x-group-code",
  "password",
  "currentpassword",
  "newpassword",
  "token",
  "accesstoken",
  "access_token",
  "refreshtoken",
  "refresh_token",
  "idtoken",
  "id_token",
  "authtoken",
  "auth_token",
  "metricstoken",
  "metrics_token",
  "secret",
  "masterkey",
  "encryption_master_key",
  "group_hash_secret",
  "service_role_key",
  "private_key",
  "envelope",
  "ciphertext",
]);

export const PINO_REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'req.headers["x-api-key"]',
  'req.headers["api-subscription-key"]',
  'req.headers["x-group-code"]',
  "res.headers['set-cookie']",
  "authorization",
  "cookie",
  "password",
  "token",
  "secret",
  "sarvamApiKey",
  "apiKey",
  "inviteCode",
  "envelope",
  "ciphertext",
];

const INLINE_SECRET_RE =
  /\b(?:sk[-_][A-Za-z0-9._-]{8,}|sb_secret_[A-Za-z0-9._-]+|Bearer\s+[A-Za-z0-9._~+/=-]+)/gi;

function scrubSecretString(text: string): string {
  return text.replace(INLINE_SECRET_RE, "[redacted]");
}

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase();
  if (REDACTED_KEYS.has(normalized)) return true;
  return (
    normalized.includes("password") ||
    normalized.includes("secret") ||
    normalized.includes("apikey") ||
    normalized.includes("api_key") ||
    normalized.includes("authorization") ||
    normalized.includes("cookie")
  );
}

export function redactValue(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (depth > 4) return "[max-depth]";
  if (value === null || value === undefined) return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: scrubSecretString(value.message),
    };
  }
  if (typeof value === "string") {
    const scrubbed = scrubSecretString(value);
    if (scrubbed.length > 512) return `${scrubbed.slice(0, 509)}...`;
    return scrubbed;
  }
  if (typeof value !== "object") return value;
  if (seen.has(value)) return "[circular]";
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.slice(0, 20).map((item) => redactValue(item, depth + 1, seen));
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = isSensitiveKey(k) ? "[redacted]" : redactValue(v, depth + 1, seen);
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

export interface LoggerOptions {
  level?: LogLevel;
  json?: boolean;
  sink?: (line: string, level: LogLevel) => void;
  base?: Record<string, unknown>;
}

export interface Logger {
  debug(message: string, fields?: Record<string, unknown>): void;
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
  child(bindings: Record<string, unknown>): Logger;
}

export function generateRequestId(): string {
  return randomBytes(8).toString("hex");
}

function numericToLevel(levelNum: number): LogLevel {
  if (levelNum >= 50) return "error";
  if (levelNum >= 40) return "warn";
  if (levelNum >= 30) return "info";
  return "debug";
}

function buildPinoDestination(
  json: boolean,
  sink?: (line: string, level: LogLevel) => void
): DestinationStream | undefined {
  if (!sink && json) return undefined;
  return {
    write(chunk: string) {
      const trimmed = chunk.trimEnd();
      let level: LogLevel = "info";
      let formatted = trimmed;
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        if (typeof parsed.level === "number") {
          level = numericToLevel(parsed.level);
        }
        if (json) {
          const { level: _lvl, time: _time, ...rest } = parsed;
          formatted = JSON.stringify({
            ts: typeof _time === "string" ? _time : new Date().toISOString(),
            level,
            ...rest,
          });
        } else {
          const { level: _lvl, time: _time, pid: _pid, hostname: _host, msg, ...fields } = parsed;
          const suffix = Object.keys(fields).length > 0 ? ` ${JSON.stringify(fields)}` : "";
          formatted = `[${level.toUpperCase()}] ${String(msg ?? "")}${suffix}`;
        }
      } catch {
        formatted = trimmed;
      }

      if (sink) {
        sink(formatted, level);
      } else if (level === "error") {
        console.error(formatted);
      } else if (level === "warn") {
        console.warn(formatted);
      } else {
        console.log(formatted);
      }
    },
  };
}

function resolveEnvLevel(explicit?: LogLevel): LogLevel {
  const candidate = (explicit ?? process.env.LOG_LEVEL?.trim().toLowerCase()) as
    | LogLevel
    | undefined;
  if (
    candidate === "debug" ||
    candidate === "info" ||
    candidate === "warn" ||
    candidate === "error"
  ) {
    return candidate;
  }
  return "info";
}

function wrapPinoInstance(instance: pino.Logger): Logger {
  const emit = (level: LogLevel, message: string, fields?: Record<string, unknown>) => {
    const safeFields = fields ? (redactValue(fields) as Record<string, unknown>) : undefined;
    if (safeFields && Object.keys(safeFields).length > 0) {
      instance[level](safeFields, scrubSecretString(message));
    } else {
      instance[level](scrubSecretString(message));
    }
  };
  return {
    debug: (message, fields) => emit("debug", message, fields),
    info: (message, fields) => emit("info", message, fields),
    warn: (message, fields) => emit("warn", message, fields),
    error: (message, fields) => emit("error", message, fields),
    child: (bindings) =>
      wrapPinoInstance(instance.child(redactValue(bindings) as Record<string, unknown>)),
  };
}

export function createLogger(options: LoggerOptions = {}): Logger {
  const level = resolveEnvLevel(options.level);
  const json = options.json ?? process.env.NODE_ENV === "production";
  const base = options.base ? (redactValue(options.base) as Record<string, unknown>) : {};
  const destination = buildPinoDestination(json, options.sink);

  const pinoInstance = pino(
    {
      level,
      base: Object.keys(base).length > 0 ? base : undefined,
      timestamp: pino.stdTimeFunctions.isoTime,
      redact: {
        paths: PINO_REDACT_PATHS,
        censor: "[redacted]",
      },
      formatters: {
        bindings: (bindings) => bindings,
      },
    },
    destination
  );

  return wrapPinoInstance(pinoInstance);
}

export function createPinoInstance(options: { level?: LogLevel } = {}): pino.Logger {
  return pino({
    level: resolveEnvLevel(options.level),
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: PINO_REDACT_PATHS,
      censor: "[redacted]",
    },
  });
}

export function createHttpLoggerMiddleware(
  options: { logger?: pino.Logger; enabled?: boolean } = {}
): express.RequestHandler {
  const active = options.enabled ?? process.env.NODE_ENV !== "test";
  if (!active) {
    return (_req, _res, next) => next();
  }
  const pinoInstance = options.logger ?? createPinoInstance();
  return pinoHttp({
    logger: pinoInstance,
    genReqId(req, res) {
      const existing = (res as express.Response).locals?.requestId;
      if (typeof existing === "string" && existing.length > 0) return existing;
      const incoming = req.headers["x-request-id"];
      if (typeof incoming === "string" && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming)) {
        return incoming;
      }
      return generateRequestId();
    },
    autoLogging: {
      ignore(req) {
        const cleanUrl = (req.url || "").split("?")[0]?.toLowerCase() ?? "";
        return (
          cleanUrl === "/api/health" ||
          cleanUrl === "/api/health/ready" ||
          !cleanUrl.startsWith("/api/")
        );
      },
    },
    customLogLevel(_req, res, err) {
      if (err || res.statusCode >= 500) return "error";
      if (res.statusCode >= 400) return "warn";
      return "info";
    },
    serializers: {
      req(req) {
        const cleanUrl = String(req.url ?? "").split("?")[0] || "/";
        return {
          id: req.id,
          method: req.method,
          url: cleanUrl,
        };
      },
      res(res) {
        return { statusCode: res.statusCode };
      },
      err(err) {
        return {
          type: err.name || "Error",
          message: scrubSecretString(String(err.message ?? "")),
          ...(err.stack ? { stack: scrubSecretString(String(err.stack)) } : {}),
        };
      },
    },
  }) as unknown as express.RequestHandler;
}

export const logger = createLogger();
