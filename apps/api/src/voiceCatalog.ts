import { z } from "zod";
import type {
  TtsModel,
  VoiceLanguageCode,
  VoiceOptionsResponse,
  VoiceSettings,
  VoiceSpeakerOption,
} from "@book-tale/shared";

function formatV4Speaker(id: string): VoiceSpeakerOption {
  const parts = id.split("_");
  const name = parts[0] ? parts[0].charAt(0).toUpperCase() + parts[0].slice(1) : id;
  const languageTag = parts[1] ?? "";
  const styleRaw = parts.slice(2).join(" ");
  const style = styleRaw ? styleRaw.charAt(0).toUpperCase() + styleRaw.slice(1) : "General";
  const langLabel = languageTag === "enhi" ? "EN/HI" : languageTag.toUpperCase();
  return {
    id,
    label: langLabel ? `${name} — ${style} (${langLabel})` : `${name} — ${style}`,
    style: parts.slice(2).join("_") || undefined,
    languageTag: languageTag || undefined,
  };
}

// All 120 verified voice IDs from Sarvam's official Bulbul v4 Pro preview docs
// (work on both bulbul:v4-pro and bulbul:v4-flash).
const V4_PREVIEW_SPEAKER_IDS = [
  "aparna_en_companion",
  "shubh_en_narration",
  "shubh_en_narration_gentle",
  "girish_en_documentary",
  "chandrika_en_stories",
  "rustom_en_suspense",
  "varun_en_suspense",
  "neha_en_latenight",
  "dev_en_conversational",
  "deven_en_conversation",
  "payal_en_edtech",
  "kalpit_en_edtech",
  "shabana_en_edtech",
  "simran_en_customer",
  "ishita_en_customer",
  "neha_en_customer",
  "simran_en_therapist",
  "simran_en_sales",
  "simran_en_ads",
  "simran_en_recovery",
  "shubh_en_recovery",
  "shubh_en_sports",
  "ashwin_en_sports",
  "ashwin_en_sports_energetic",
  "dev_en_recovery",
  "rohan_en_recovery",
  "nachiket_en_ads",
  "varun_en_ads",
  "ojas_en_social",
  "nupur_en_kids",
  "sanchita_en_insurance",
  "sanchita_enhi_companion",
  "ishita_enhi_companion",
  "shubh_enhi_companion",
  "ishita_enhi_customer_expressive",
  "shubh_enhi_banking",
  "simran_enhi_banking_expressive",
  "roopa_hi_narration",
  "simran_hi_narration",
  "anand_hi_documentary",
  "mahesh_hi_documentary",
  "ratan_hi_documentary",
  "ritu_hi_conversation",
  "simran_hi_conversation",
  "mohit_hi_conversational",
  "sarika_hi_conversation",
  "roopa_hi_conversational",
  "roopa_hi_companion",
  "suman_hi_companion",
  "shalini_hi_companion",
  "sanchita_hi_romantic",
  "ratan_hi_latenight",
  "ratan_hi_latenight_warm",
  "simran_hi_latenight",
  "mukul_hi_suspense",
  "shubh_hi_stories_mixed",
  "chhavi_hi_kids",
  "kunal_hi_kids",
  "ritu_hi_kids",
  "ashok_hi_character",
  "advait_hi_character",
  "girish_hi_devotional",
  "nachiket_hi_devotional",
  "ratan_hi_devotional",
  "mani_hi_devotional",
  "ishita_hi_devotional",
  "shubh_hi_devotional",
  "ashok_hi_news",
  "shreya_hi_news",
  "anand_hi_news",
  "simran_hi_news",
  "simran_hi_news_breaking",
  "shruti_hi_edtech",
  "ishita_hi_edtech",
  "ritu_hi_edtech",
  "sanchita_hi_edtech",
  "aarti_hi_customer",
  "aparna_hi_customer",
  "ratan_hi_customer_expressive",
  "ritu_hi_customer_warm",
  "ishita_hi_banking",
  "ritu_hi_banking",
  "sanchita_hi_banking",
  "ritu_hi_insurance",
  "roopa_hi_recovery",
  "ratan_hi_recovery",
  "simran_hi_recovery",
  "tarun_hi_sales",
  "simran_hi_sales",
  "ritu_hi_sales",
  "simran_hi_assistant",
  "sanchita_hi_assistant",
  "sanchita_hi_interview",
  "sanchita_hi_feedback",
  "ishita_hi_ads",
  "ishita_hi_ads_informal",
  "shubh_hi_ads",
  "sunny_hi_ads",
  "ritu_hi_ads_informal",
  "sanchita_hi_ads_formal",
  "mukul_hi_ads",
  "aryaman_hi_ads",
  "ratan_hi_social",
  "rehan_hi_social",
  "shalini_hi_social",
  "chirag_hi_social",
  "ritu_hi_social_lively",
  "sunny_hi_reels",
  "vipul_hi_social",
  "suhani_hi_social",
  "ratan_hi_sports",
  "bimal_bn_suspense",
  "aravind_ta_suspense",
  "gokul_ta_narration",
  "kavitha_te_narration",
  "tarun_te_narration",
  "suchitra_kn_narration",
  "mrunal_mr_narration",
  "mukul_mr_stories",
  "harpreet_pa_narration",
] as const;

const V4_FLASH_EXTRA_IDS = [
  "aditi_en_stories",
  "amelia_en_conversational",
  "aparna_en_edtech",
  "girish_en_devotional",
  "ishita_en_stories",
  "ritu_en_latenight",
  "roopa_en_conversational",
  "sanchita_en_social",
  "sarang_en_narration",
  "shalini_en_companion",
  "shubh_en_audiobook",
  "simran_en_conversation",
  "simran_en_narration",
  "sophia_en_conversational",
  "sunny_en_social",
  "zarina_en_conversation",
  "sanchita_en_companion",
  "simran_enhi_customer",
  "shubh_enhi_ads",
] as const;

const V4_SPEAKERS: VoiceSpeakerOption[] = [
  ...V4_FLASH_EXTRA_IDS,
  ...V4_PREVIEW_SPEAKER_IDS,
].map(formatV4Speaker);

const V4_PRO_SPEAKERS: VoiceSpeakerOption[] = V4_PREVIEW_SPEAKER_IDS.map(formatV4Speaker);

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
  pace: { min: 0.5, max: 2.0, step: 0.01 },
  pitch: { min: -0.5, max: 0.5, step: 0.01 },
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
