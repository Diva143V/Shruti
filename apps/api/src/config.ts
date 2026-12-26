export type SarvamMode = "demo" | "live";
export type MemoryMode = "off" | "demo" | "live";

export interface AppConfig {
  nodeEnv: string;
  isProduction: boolean;
  host: string;
  port: number;
  trustProxy: boolean;
  sarvamMode: SarvamMode;
  sarvamApiKey: string;
  hindsightMode: MemoryMode;
  hindsightApiUrl: string;
  hindsightApiKey: string;
  supabaseUrl: string;
  supabasePublishableKey: string;
  supabaseSecretKey: string;
  authRequired: boolean;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV || "development";
  const isProduction = nodeEnv === "production";
  const rawPort = Number(env.PORT || 3001);
  const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 3001;
  const host = env.HOST?.trim() || (isProduction ? "0.0.0.0" : "127.0.0.1");
  const trustProxy = env.TRUST_PROXY === "1" || env.TRUST_PROXY === "true" || isProduction;
  const sarvamMode: SarvamMode = env.SARVAM_MODE === "live" ? "live" : "demo";
  const rawHindsightMode = env.HINDSIGHT_MODE?.trim().toLowerCase();
  const hindsightMode: MemoryMode =
    rawHindsightMode === "live" || rawHindsightMode === "demo" ? rawHindsightMode : "off";
  const hindsightApiUrl = (env.HINDSIGHT_API_URL?.trim() || "https://api.hindsight.ai").replace(
    /\/+$/,
    ""
  );
  const supabaseUrl = (env.SUPABASE_URL?.trim() || "").replace(/\/+$/, "");
  const supabasePublishableKey =
    env.SUPABASE_PUBLISHABLE_KEY?.trim() || env.SUPABASE_ANON_KEY?.trim() || "";
  const supabaseSecretKey =
    env.SUPABASE_SECRET_KEY?.trim() || env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";

  return {
    nodeEnv,
    isProduction,
    host,
    port,
    trustProxy,
    sarvamMode,
    sarvamApiKey: env.SARVAM_API_KEY?.trim() || "",
    hindsightMode,
    hindsightApiUrl,
    hindsightApiKey: env.HINDSIGHT_API_KEY?.trim() || "",
    supabaseUrl,
    supabasePublishableKey,
    supabaseSecretKey,
    authRequired: Boolean(supabaseUrl && supabasePublishableKey),
  };
}
