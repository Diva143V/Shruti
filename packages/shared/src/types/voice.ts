import type { BookEvidenceRecord, BookReferenceLink } from "./books.js";
import type { CitationCheck, SocraticPersonaId, SpokenSegment } from "./debate.js";

export interface Message {
  role: "user" | "assistant";
  content: string;
}

export type VoiceSessionState = "ready" | "listening" | "finalizing" | "responding" | "error";

export type TurnMode = "debate" | "narration" | "digest";

export type TtsModel = "bulbul:v4-flash" | "bulbul:v4-pro" | "bulbul:v3";

export type VoiceLanguageCode =
  | "en-IN"
  | "hi-IN"
  | "bn-IN"
  | "gu-IN"
  | "kn-IN"
  | "ml-IN"
  | "mr-IN"
  | "od-IN"
  | "pa-IN"
  | "ta-IN"
  | "te-IN";

export interface CustomGlossaryEntry {
  term: string;
  replacement: string;
  caseSensitive?: boolean;
}

export interface VoiceSettings {
  ttsModel: TtsModel;
  speaker: string;
  languageCode: VoiceLanguageCode;
  pace: number;
  pitch: number;
  loudness: number;
  temperature: number;
}

export interface VoiceSpeakerOption {
  id: string;
  label: string;
  style?: string;
  languageTag?: string;
}

export interface VoiceModelOption {
  id: TtsModel;
  label: string;
  defaultSpeaker: string;
  supportsCustomSpeaker: boolean;
  supportsTemperature?: boolean;
  transportNote?: string;
  speakers: VoiceSpeakerOption[];
}

export interface VoiceOptionsResponse {
  defaults: VoiceSettings;
  models: VoiceModelOption[];
  languages: { code: VoiceLanguageCode; label: string }[];
  ranges: {
    pace: { min: number; max: number; step: number };
    pitch: { min: number; max: number; step: number };
    loudness: { min: number; max: number; step: number };
    temperature: { min: number; max: number; step: number };
  };
}

export type VoiceClientEvent =
  | {
      type: "turn.start";
      turnId: string;
      language?: string;
      mode?: TurnMode;
      groupCode?: string;
      useMemory?: boolean;
      messages?: Message[];
      interruptedSegment?: SpokenSegment;
      voice?: VoiceSettings;
      glossary?: CustomGlossaryEntry[];
      customPrompt?: string;
      persona?: SocraticPersonaId;
    }
  | { type: "turn.end"; turnId: string }
  | {
      type: "turn.text";
      turnId: string;
      text: string;
      mode?: TurnMode;
      groupCode?: string;
      useMemory?: boolean;
      messages?: Message[];
      interruptedSegment?: SpokenSegment;
      voice?: VoiceSettings;
      glossary?: CustomGlossaryEntry[];
      customPrompt?: string;
      persona?: SocraticPersonaId;
    }
  | { type: "reply.stop"; replyId: string }
  | { type: "segment.played"; replyId: string; segmentId: string };

export type VoiceServerEvent =
  | { type: "session.state"; state: VoiceSessionState }
  | { type: "transcript.partial"; turnId: string; text: string }
  | { type: "transcript.final"; turnId: string; text: string }
  | {
      type: "reply.segment";
      replyId: string;
      segment: SpokenSegment;
      resolvedEvidence?: BookEvidenceRecord[];
    }
  | { type: "reply.segment_end"; replyId: string; segmentId: string }
  | {
      type: "reply.complete";
      replyId: string;
      interrupted: boolean;
      incomplete?: boolean;
      grounding?: CitationCheck;
      verseRefs?: BookReferenceLink[];
    }
  | { type: "error"; code: string; message: string; turnId?: string; replyId?: string };
