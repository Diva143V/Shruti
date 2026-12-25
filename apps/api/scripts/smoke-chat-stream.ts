/**
 * Day 1 smoke test for Sarvam 105B Conversations SSE streaming.
 * Reads SARVAM_API_KEY from environment (run with: npx tsx --env-file-if-exists=.env apps/api/scripts/smoke-chat-stream.ts).
 */

async function main(): Promise<void> {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    throw new Error(
      "SARVAM_API_KEY is missing. Set it in root .env before running smoke-chat-stream.ts."
    );
  }

  const start = performance.now();
  const response = await fetch("https://api.sarvam.ai/v2/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "api-subscription-key": apiKey,
    },
    signal: AbortSignal.timeout(30_000),
    body: JSON.stringify({
      model: "sarvam-105b-conversations",
      max_tokens: 150,
      temperature: 0.6,
      stream: true,
      stream_options: { include_usage: true },
      messages: [
        {
          role: "system",
          content:
            "You are an AI Socratic book debate partner. Reply in 2 crisp spoken-friendly sentences and end with one focused question.",
        },
        {
          role: "user",
          content: "Isn't Mill's harm principle too vague for modern cities?",
        },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(
      `Sarvam SSE request failed (${response.status}): ${errText.slice(0, 300)}`
    );
  }
  if (!response.body) {
    throw new Error("Sarvam SSE response returned no body stream.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let ttftMs: number | null = null;
  let chunkCount = 0;
  let emptyChoicesCount = 0;
  let sawDone = false;
  let usage: unknown = null;
  let text = "";
  let firstChunkKeys: string[] | null = null;

  function processLine(rawLine: string): void {
    const line = rawLine.trim();
    if (!line.startsWith("data:")) return;
    const payload = line.slice(5).trim();
    if (!payload) return;
    if (payload === "[DONE]") {
      sawDone = true;
      return;
    }

    let parsed: { choices?: { delta?: { content?: string } }[]; usage?: unknown };
    try {
      parsed = JSON.parse(payload) as {
        choices?: { delta?: { content?: string } }[];
        usage?: unknown;
      };
    } catch {
      return;
    }
    if (!firstChunkKeys) {
      firstChunkKeys = Object.keys(parsed);
    }
    chunkCount += 1;
    if (parsed.usage) usage = parsed.usage;
    if (!parsed.choices || parsed.choices.length === 0) {
      emptyChoicesCount += 1;
      return;
    }
    const delta = parsed.choices[0]?.delta?.content;
    if (delta) {
      if (ttftMs === null) {
        ttftMs = Math.round(performance.now() - start);
      }
      text += delta;
    }
  }

  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      buffer += decoder.decode();
      if (buffer.trim()) processLine(buffer);
      break;
    }
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const rawLine of lines) {
      processLine(rawLine);
    }
  }

  if (!sawDone || !text.trim()) {
    throw new Error(`Sarvam SSE stream incomplete (sawDone=${sawDone}, replyLen=${text.trim().length}).`);
  }

  console.log(
    JSON.stringify(
      {
        check: "sarvam_105b_sse_stream",
        status: response.status,
        contentType: response.headers.get("content-type"),
        ttftMs,
        totalMs: Math.round(performance.now() - start),
        chunkCount,
        emptyChoicesCount,
        sawDone,
        firstChunkKeys,
        usage,
        replyText: text.trim(),
      },
      null,
      2
    )
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
