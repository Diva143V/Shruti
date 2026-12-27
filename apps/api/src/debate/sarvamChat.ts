import type { Message } from "@book-tale/shared";

export interface ChatModelOptions {
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  apiKey?: string;
}

export async function callChatModel(
  systemPrompt: string,
  messages: Message[],
  options: ChatModelOptions = {},
  fetchImpl: typeof fetch = fetch
): Promise<string> {
  const apiKey = options.apiKey !== undefined ? options.apiKey.trim() : process.env.SARVAM_API_KEY;
  if (!apiKey) {
    throw new Error("Add your Sarvam API key in Profile or Voice settings to use live AI debates.");
  }
  const timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? 30000);
  const requestSignal = options.signal
    ? AbortSignal.any([timeoutSignal, options.signal])
    : timeoutSignal;
  const response = await fetchImpl("https://api.sarvam.ai/v2/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    signal: requestSignal,
    body: JSON.stringify({
      model: "sarvam-105b-conversations",
      max_tokens: options.maxTokens ?? 300,
      temperature: options.temperature ?? 0.6,
      messages: [{ role: "system", content: systemPrompt }, ...messages],
    }),
  });
  if (!response.ok) {
    const error = new Error(
      `Sarvam request failed (${response.status}). Check your account quota and API configuration.`
    ) as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  const data = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content?.trim()) {
    throw new Error("Sarvam returned an empty reply. Try again.");
  }
  return content.trim();
}
