import type { VoiceLanguageCode } from "./voice.js";

export type TranslateModel = "mayura:v1" | "sarvam-translate:v1";

export type TranslateMode =
  | "formal"
  | "modern-colloquial"
  | "classic-colloquial"
  | "code-mixed";

export interface TranslateRequest {
  text: string;
  targetLanguageCode: VoiceLanguageCode;
  sourceLanguageCode?: VoiceLanguageCode | "auto";
  model?: TranslateModel;
  mode?: TranslateMode;
  customPrompt?: string;
}

export interface TranslateResponse {
  translatedText: string;
  strategy: "translate" | "prompt";
  model: string;
  mode: TranslateMode;
  targetLanguageCode: VoiceLanguageCode;
  cached: boolean;
  truncated?: boolean;
}
