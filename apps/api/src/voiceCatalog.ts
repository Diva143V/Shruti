import { z } from "zod";
import type {
  TtsModel,
  VoiceLanguageCode,
  VoiceOptionsResponse,
  VoiceSettings,
  VoiceSpeakerOption,
} from "@book-tale/shared";

const V4_SPEAKERS: VoiceSpeakerOption[] = [
  { id: "sanchita_en_companion", label: "Sanchita — Companion (EN)", style: "companion", languageTag: "en" },
  { id: "aparna_en_companion", label: "Aparna — Companion (EN)", style: "companion", languageTag: "en" },
  { id: "shubh_en_narration", label: "Shubh — Narration (EN)", style: "narration", languageTag: "en" },
  { id: "girish_en_documentary", label: "Girish — Documentary (EN)", style: "documentary", languageTag: "en" },
  { id: "chandrika_en_stories", label: "Chandrika — Stories (EN)", style: "stories", languageTag: "en" },
  { id: "rustom_en_suspense", label: "Rustom — Suspense (EN)", style: "suspense", languageTag: "en" },
  { id: "varun_en_suspense", label: "Varun — Suspense (EN)", style: "suspense", languageTag: "en" },
  { id: "neha_en_latenight", label: "Neha — Latenight (EN)", style: "latenight", languageTag: "en" },
  { id: "dev_en_conversational", label: "Dev — Conversational (EN)", style: "conversational", languageTag: "en" },
  { id: "payal_en_edtech", label: "Payal — Teaching (EN)", style: "edtech", languageTag: "en" },
  { id: "kalpit_en_edtech", label: "Kalpit — Teaching (EN)", style: "edtech", languageTag: "en" },
  { id: "simran_en_customer", label: "Simran — Customer (EN)", style: "customer", languageTag: "en" },
  { id: "sanchita_enhi_companion", label: "Sanchita — Companion (EN/HI)", style: "companion", languageTag: "enhi" },
  { id: "shubh_enhi_companion", label: "Shubh — Companion (EN/HI)", style: "companion", languageTag: "enhi" },
  { id: "simran_enhi_customer", label: "Simran — Customer (EN/HI)", style: "customer", languageTag: "enhi" },
  { id: "shubh_enhi_ads", label: "Shubh — Ads (EN/HI)", style: "ads", languageTag: "enhi" },
  { id: "roopa_hi_narration", label: "Roopa — Narration (HI)", style: "narration", languageTag: "hi" },
  { id: "simran_hi_narration", label: "Simran — Narration (HI)", style: "narration", languageTag: "hi" },
  { id: "anand_hi_documentary", label: "Anand — Documentary (HI)", style: "documentary", languageTag: "hi" },
  { id: "ritu_hi_conversation", label: "Ritu — Conversation (HI)", style: "conversation", languageTag: "hi" },
  { id: "mrunal_mr_narration", label: "Mrunal — Narration (MR)", style: "narration", languageTag: "mr" },
  { id: "gokul_ta_narration", label: "Gokul — Narration (TA)", style: "narration", languageTag: "ta" },
  { id: "kavitha_te_narration", label: "Kavitha — Narration (TE)", style: "narration", languageTag: "te" },
  { id: "suchitra_kn_narration", label: "Suchitra — Narration (KN)", style: "narration", languageTag: "kn" },
  { id: "harpreet_pa_narration", label: "Harpreet — Narration (PA)", style: "narration", languageTag: "pa" },
];

const V4_PRO_SPEAKERS: VoiceSpeakerOption[] = [
  { id: "aparna_en_companion", label: "Aparna — Companion (EN)", style: "companion", languageTag: "en" },
  ...V4_SPEAKERS.filter((s) => s.id !== "aparna_en_companion" && s.id !== "sanchita_en_companion" && s.id !== "simran_enhi_customer" && s.id !== "shubh_enhi_ads"),
];

const V3_SPEAKER_IDS = [
  "shubh", "aditya", "ritu", "priya", "neha", "rahul", "pooja", "rohan",
  "simran", "kavya", "amit", "dev", "ishita", "shreya", "ratan", "varun",
  "manan", "sumit", "roopa", "kabir", "aayan", "ashutosh", "advait", "anand",
  "tanya", "tarun", "sunny", "mani", "gokul", "vijay", "shruti", "suhani",
  "mohit", "kavitha", "rehan", "soham", "rupali",
] as const;

const V3_SPEAKERS: VoiceSpeakerOption[] = V3_SPEAKER_IDS.map((id) => ({
  id,
  label: id.charAt(0).toUpperCase() + id.slice(1),
}));

const V3_SPEAKER_SET = new Set<string>(V3_SPEAKER_IDS);
const CUSTOM_V4_SPEAKER_RE = /^[a-z0-9_]{2,64}$/;

const LANGUAGE_CODES = [
  "en-IN", "hi-IN", "bn-IN", "gu-IN", "kn-IN", "ml-IN",
  "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN",
] as const satisfies readonly VoiceLanguageCode[];

const LANGUAGES: { code: VoiceLanguageCode; label: string }[] = [
  { code: "en-IN", label: "English (India)" },
  { code: "hi-IN", label: "Hindi" },
  { code: "bn-IN", label: "Bengali" },
  { code: "gu-IN", label: "Gujarati" },
  { code: "kn-IN", label: "Kannada" },
  { code: "ml-IN", label: "Malayalam" },
  { code: "mr-IN", label: "Marathi" },
  { code: "od-IN", label: "Odia" },
  { code: "pa-IN", label: "Punjabi" },
  { code: "ta-IN", label: "Tamil" },
  { code: "te-IN", label: "Telugu" },
];

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  ttsModel: "bulbul:v4-flash",
  speaker: "sanchita_en_companion",
  languageCode: "en-IN",
  pace: 1.0,
  pitch: 0.0,
  loudness: 1.0,
  temperature: 0.6,
};

export const VOICE_RANGES = {
  pace: { min: 0.5, max: 2.0, step: 0.05 },
  pitch: { min: -0.5, max: 0.5, step: 0.05 },
  loudness: { min: 0.1, max: 2.5, step: 0.1 },
  temperature: { min: 0.01, max: 1.0, step: 0.05 },
};

export const VOICE_OPTIONS: VoiceOptionsResponse = {
  defaults: DEFAULT_VOICE_SETTINGS,
  models: [
    {
      id: "bulbul:v4-flash",
      label: "Bulbul v4 Flash (fast live voice)",
      defaultSpeaker: "sanchita_en_companion",
      supportsCustomSpeaker: true,
      supportsTemperature: true,
      transportNote: "WebSocket streaming — best for low-latency live debate.",
      speakers: V4_SPEAKERS,
    },
    {
      id: "bulbul:v4-pro",
      label: "Bulbul v4 Pro (expressive REST, limited access)",
      defaultSpeaker: "aparna_en_companion",
      supportsCustomSpeaker: true,
      supportsTemperature: false,
      transportNote:
        "REST API (<=500 chars/chunk, up to 90s). Supports emotion/sound tags like <happy>, <whisper>, [LAUGH], [SIGH]. Temperature has no effect on Pro.",
      speakers: V4_PRO_SPEAKERS,
    },
    {
      id: "bulbul:v3",
      label: "Bulbul v3 (37 classic voices)",
      defaultSpeaker: "shubh",
      supportsCustomSpeaker: false,
      supportsTemperature: true,
      transportNote: "WebSocket streaming with classic named speakers.",
      speakers: V3_SPEAKERS,
    },
  ],
  languages: LANGUAGES,
  ranges: VOICE_RANGES,
};

export const voiceSettingsSchema = z
  .object({
    ttsModel: z.enum(["bulbul:v4-flash", "bulbul:v4-pro", "bulbul:v3"] satisfies readonly TtsModel[]),
    speaker: z.string().trim().min(2).max(64),
    languageCode: z.enum(LANGUAGE_CODES),
    pace: z.number().finite().min(VOICE_RANGES.pace.min).max(VOICE_RANGES.pace.max),
    pitch: z.number().finite().min(VOICE_RANGES.pitch.min).max(VOICE_RANGES.pitch.max),
    loudness: z.number().finite().min(VOICE_RANGES.loudness.min).max(VOICE_RANGES.loudness.max),
    temperature: z
      .number()
      .finite()
      .min(VOICE_RANGES.temperature.min)
      .max(VOICE_RANGES.temperature.max),
  })
  .superRefine((value, ctx) => {
    if (value.ttsModel === "bulbul:v3") {
      if (!V3_SPEAKER_SET.has(value.speaker)) {
        ctx.addIssue({
          code: "custom",
          path: ["speaker"],
          message: `Speaker "${value.speaker}" is not a valid bulbul:v3 voice.`,
        });
      }
      return;
    }
    if (!CUSTOM_V4_SPEAKER_RE.test(value.speaker)) {
      ctx.addIssue({
        code: "custom",
        path: ["speaker"],
        message: `${value.ttsModel} speaker ID must use lowercase letters, numbers, and underscores.`,
      });
    }
  });

export function resolveVoiceSettings(input?: Partial<VoiceSettings>): VoiceSettings {
  if (!input) return { ...DEFAULT_VOICE_SETTINGS };
  const merged = { ...DEFAULT_VOICE_SETTINGS, ...input };
  const parsed = voiceSettingsSchema.safeParse(merged);
  return parsed.success ? parsed.data : { ...DEFAULT_VOICE_SETTINGS };
}
