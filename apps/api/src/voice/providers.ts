import type { VoiceProviders } from "./protocol.js";
import { openSarvamStt, streamSarvamChat } from "./sttClient.js";
import { openSarvamTtsStream, synthesizeSarvamSegment } from "./ttsStream.js";

export function createSarvamProviders(): VoiceProviders {
  return {
    openStt: openSarvamStt,
    streamChat: streamSarvamChat,
    openTtsStream: openSarvamTtsStream,
    synthesizeSegment: synthesizeSarvamSegment,
  };
}

export function createDemoProviders(): VoiceProviders {
  return {
    openStt(_params, handlers) {
      let closed = false;
      return {
        sendAudio() {
          if (!closed) handlers.onPartial("Testing voice input…");
        },
        endSpeech() {
          if (closed) return;
          closed = true;
          handlers.onFinal("Demo voice turn: what is the strongest objection to this thesis?");
        },
        close() {
          closed = true;
        },
      };
    },
    async streamChat(params, onDelta) {
      const reply =
        "This is a demo voice reply with no Sarvam credits used. Even strong arguments face real-world edge cases when tested against everyday trade-offs. What concrete counterexample pushes back on this claim?";
      params.signal.throwIfAborted();
      onDelta(reply);
    },
    async synthesizeSegment(_text, _apiKey, options) {
      options.signal.throwIfAborted();
      // 100 ms silent 24 kHz mono linear16 PCM keeps demo flow deterministic at zero cost.
      options.onAudio(Buffer.alloc(4800));
    },
  };
}
