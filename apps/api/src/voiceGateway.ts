export { attachVoiceGateway } from "./voice/gateway.js";
export { chunkTextForPro } from "./voice/sentenceSplitter.js";
export { stripWavHeaderIfPresent } from "./voice/ttsStream.js";
export type {
  SttHandlers,
  SttSession,
  TtsStreamSession,
  TtsSynthesizeOptions,
  VoiceGatewayDeps,
  VoiceProviders,
} from "./voice/protocol.js";
