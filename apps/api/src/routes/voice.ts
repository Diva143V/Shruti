import { Router } from "express";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import { applyProEmotionTags } from "../emotionTags.js";
import { createMemoryCacheStore } from "../infra/cacheStore.js";
import { logMemoryError } from "../memory.js";
import type { RateLimiter } from "../middleware/rateLimit.js";
import { withRequestSignal } from "../middleware/requestContext.js";
import { hasSessionSarvamKey, resolveSarvamKey } from "../userKeys.js";
import { applyPronunciationGlossary, customGlossarySchema } from "../voice/glossary.js";
import { resolveVoiceSettings, VOICE_OPTIONS, voiceSettingsSchema } from "../voiceCatalog.js";
import { chunkTextForPro } from "../voiceGateway.js";

const previewRequestSchema = z.object({
  voice: voiceSettingsSchema.optional(),
  text: z.string().trim().min(1).max(140).optional(),
});

const speakRequestSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  voice: voiceSettingsSchema.optional(),
  glossary: customGlossarySchema.optional(),
  mood: z
    .enum([
      "suspense",
      "solemn",
      "contemplative",
      "warm",
      "intimate",
      "lively",
      "scholarly",
      "devotional",
    ])
    .optional(),
});

function defaultPreviewText(languageCode: string): string {
  switch (languageCode) {
    case "hi-IN":
      return "नमस्ते! आज हम किस किताब पर बहस करें?";
    case "bn-IN":
      return "নমস্কার! আজ আমরা কোন বই নিয়ে আলোচনা করব?";
    case "ta-IN":
      return "வணக்கம்! இன்று எந்தப் புத்தகத்தைப் பற்றி விவாதிக்கலாம்?";
    case "te-IN":
      return "నమస్కారం! ఈరోజు మనం ఏ పుస్తకం గురించి చర్చిద్దాం?";
    case "mr-IN":
      return "नमस्कार! आज आपण कोणत्या पुस्तकावर चर्चा करायची?";
    case "gu-IN":
      return "નમસ્તે! આજે આપણે કયા પુસ્તક પર ચર્ચા કરીશું?";
    case "kn-IN":
      return "ನಮಸ್ಕಾರ! ಇಂದು ನಾವು ಯಾವ ಪುಸ್ತಕದ ಬಗ್ಗೆ ಚರ್ಚಿಸೋಣ?";
    case "ml-IN":
      return "നമസ്കാരം! ഇന്ന് നമുക്ക് ഏത് പുസ്തകത്തെക്കുറിച്ച് ചർച്ച ചെയ്യാം?";
    case "pa-IN":
      return "ਸਤ ਸ੍ਰੀ ਅਕਾਲ! ਅੱਜ ਅਸੀਂ ਕਿਸ ਕਿਤਾਬ 'ਤੇ ਚਰਚਾ ਕਰੀਏ?";
    case "od-IN":
      return "ନମସ୍କାର! ଆଜି ଆମେ କେଉଁ ବହି ବିଷୟରେ ଆଲୋଚନା କରିବା?";
    default:
      return "Hello! Which claim from this book would you like to challenge today?";
  }
}

export function createVoiceRouter(options: { config: AppConfig; limiter: RateLimiter }) {
  const router = Router();
  const { config, limiter } = options;
  const previewAudioCache = createMemoryCacheStore<Buffer>({
    name: "voice_preview",
    maxEntries: 40,
    defaultTtlMs: 60 * 60_000,
  });
  const speakAudioCache = createMemoryCacheStore<string[]>({
    name: "voice_speak",
    maxEntries: 40,
    defaultTtlMs: 60 * 60_000,
  });

  router.get("/voice/options", (_req, res) => res.json(VOICE_OPTIONS));

  router.post("/voice/preview", limiter.rateLimitByIp(15, "voice-preview"), async (req, res) => {
    const parsed = previewRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid voice preview settings." });
      return;
    }
    const voice = resolveVoiceSettings(parsed.data.voice);
    const sampleText = parsed.data.text ?? defaultPreviewText(voice.languageCode);
    const apiKey = resolveSarvamKey(res.locals.owner, config.sarvamApiKey);
    const useSharedCache = !hasSessionSarvamKey(res.locals.owner);

    if (config.sarvamMode !== "live" || !apiKey) {
      res
        .status(422)
        .json({ error: "Add a Sarvam API key or enable live mode to preview voices." });
      return;
    }

    const cacheKey = JSON.stringify([
      voice.ttsModel,
      voice.speaker,
      voice.languageCode,
      voice.pace,
      voice.pitch,
      voice.loudness,
      voice.ttsModel === "bulbul:v4-pro" ? null : voice.temperature,
      "mp3-24000-preproc",
      sampleText,
    ]);
    if (useSharedCache) {
      const cached = previewAudioCache.get(cacheKey);
      if (cached) {
        res.setHeader("Content-Type", "audio/mpeg");
        res.setHeader("Cache-Control", "private, max-age=3600");
        res.send(cached);
        return;
      }
    }

    await withRequestSignal(res, async (signal) => {
      try {
        const timeoutSignal = AbortSignal.timeout(
          voice.ttsModel === "bulbul:v4-pro" ? 90_000 : 25_000
        );
        const upstream = await fetch("https://api.sarvam.ai/text-to-speech", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "api-subscription-key": apiKey,
          },
          signal: AbortSignal.any([timeoutSignal, signal]),
          body: JSON.stringify({
            text: sampleText,
            language_code: voice.languageCode,
            model: voice.ttsModel,
            speaker: voice.speaker,
            pace: voice.pace,
            pitch: voice.pitch,
            loudness: voice.loudness,
            ...(voice.ttsModel === "bulbul:v4-pro" ? {} : { temperature: voice.temperature }),
            enable_preprocessing: true,
            output_audio_codec: "mp3",
            speech_sample_rate: 24000,
          }),
        });
        if (!upstream.ok) {
          if (upstream.status === 401 || upstream.status === 403) {
            res
              .status(upstream.status)
              .json({ error: "Sarvam rejected this API key for voice preview." });
            return;
          }
          if (upstream.status === 422) {
            res
              .status(422)
              .json({ error: "This voice model is not enabled on your Sarvam account." });
            return;
          }
          if (upstream.status === 400) {
            res
              .status(400)
              .json({ error: "Sarvam rejected this speaker or language combination." });
            return;
          }
          res.status(502).json({ error: "Unable to preview voice right now." });
          return;
        }
        const data = (await upstream.json()) as { audios?: unknown[] };
        const b64 = data.audios?.[0];
        if (typeof b64 !== "string" || !b64.trim()) {
          res.status(502).json({ error: "Preview returned empty audio." });
          return;
        }
        const audioBuffer = Buffer.from(b64, "base64");
        if (useSharedCache) {
          previewAudioCache.set(cacheKey, audioBuffer);
        }
        if (!res.destroyed) {
          res.setHeader("Content-Type", "audio/mpeg");
          res.setHeader("Cache-Control", "private, max-age=3600");
          res.send(audioBuffer);
        }
      } catch (error) {
        if (signal.aborted || res.destroyed) return;
        logMemoryError("voice-preview", error);
        res.status(502).json({ error: "Unable to preview voice right now." });
      }
    });
  });

  router.post("/voice/speak", limiter.rateLimitByIp(20, "voice-speak"), async (req, res) => {
    const parsed = speakRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Provide valid text (1–2000 chars) and voice settings." });
      return;
    }
    const voice = resolveVoiceSettings(parsed.data.voice);
    const apiKey = resolveSarvamKey(res.locals.owner, config.sarvamApiKey);
    const customGlossary = parsed.data.glossary;
    const hasCustomGlossary = Boolean(customGlossary && customGlossary.length > 0);
    const useSharedCache = !hasSessionSarvamKey(res.locals.owner) && !hasCustomGlossary;

    if (config.sarvamMode !== "live" || !apiKey) {
      res
        .status(422)
        .json({ error: "Add a Sarvam API key or enable live mode to narrate replies." });
      return;
    }

    const cacheKey = JSON.stringify([
      voice.ttsModel,
      voice.speaker,
      voice.languageCode,
      voice.pace,
      voice.pitch,
      voice.loudness,
      voice.ttsModel === "bulbul:v4-pro" ? (parsed.data.mood ?? null) : voice.temperature,
      "mp3-24000-preproc",
      parsed.data.text,
    ]);
    if (useSharedCache) {
      const cached = speakAudioCache.get(cacheKey);
      if (cached) {
        res.json({ format: "audio/mpeg", chunks: cached });
        return;
      }
    }

    const preparedText = applyPronunciationGlossary(parsed.data.text, {
      languageCode: voice.languageCode,
      customEntries: customGlossary,
    });
    const textChunks =
      voice.ttsModel === "bulbul:v4-pro" ? chunkTextForPro(preparedText, 480) : [preparedText];

    await withRequestSignal(res, async (signal) => {
      try {
        const aggregateDeadline = AbortSignal.timeout(
          voice.ttsModel === "bulbul:v4-pro" ? 120_000 : 35_000
        );
        const audios: string[] = [];
        for (const chunk of textChunks) {
          signal.throwIfAborted();
          aggregateDeadline.throwIfAborted();
          const ttsText = applyProEmotionTags(chunk, voice.ttsModel, parsed.data.mood);
          const upstream = await fetch("https://api.sarvam.ai/text-to-speech", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "api-subscription-key": apiKey,
            },
            signal: AbortSignal.any([
              AbortSignal.timeout(voice.ttsModel === "bulbul:v4-pro" ? 90_000 : 25_000),
              aggregateDeadline,
              signal,
            ]),
            body: JSON.stringify({
              text: ttsText,
              language_code: voice.languageCode,
              model: voice.ttsModel,
              speaker: voice.speaker,
              pace: voice.pace,
              pitch: voice.pitch,
              loudness: voice.loudness,
              ...(voice.ttsModel === "bulbul:v4-pro" ? {} : { temperature: voice.temperature }),
              enable_preprocessing: true,
              output_audio_codec: "mp3",
              speech_sample_rate: 24000,
            }),
          });
          if (!upstream.ok) {
            if (upstream.status === 401 || upstream.status === 403) {
              res
                .status(upstream.status)
                .json({ error: "Sarvam rejected this API key for narration." });
              return;
            }
            if (upstream.status === 422) {
              res
                .status(422)
                .json({ error: "This voice model is not enabled on your Sarvam account." });
              return;
            }
            if (upstream.status === 400) {
              res
                .status(400)
                .json({ error: "Sarvam rejected this speaker or language combination." });
              return;
            }
            res.status(502).json({ error: "Unable to narrate this message right now." });
            return;
          }
          const data = (await upstream.json()) as { audios?: unknown[] };
          const b64 = data.audios?.[0];
          if (typeof b64 !== "string" || !b64.trim()) {
            res.status(502).json({ error: "Narration returned empty audio." });
            return;
          }
          audios.push(b64);
        }

        if (useSharedCache && audios.length > 0) {
          speakAudioCache.set(cacheKey, audios);
        }
        if (!res.destroyed && !signal.aborted) {
          res.json({ format: "audio/mpeg", chunks: audios });
        }
      } catch (error) {
        if (signal.aborted || res.destroyed) return;
        logMemoryError("voice-speak", error);
        res.status(502).json({ error: "Unable to narrate this message right now." });
      }
    });
  });

  return router;
}
