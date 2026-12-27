/**
 * Generates procedural pink/brown noise buffers with equal-power loop crossfades
 * and caches decoded audio recordings fetched from /audio/.
 */
export class AudioBufferCache {
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private brownNoiseBuffer: AudioBuffer | null = null;
  private recordingCache = new Map<string, Promise<AudioBuffer>>();

  getPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.pinkNoiseBuffer && this.pinkNoiseBuffer.sampleRate === ctx.sampleRate) {
      return this.pinkNoiseBuffer;
    }
    const sr = ctx.sampleRate;
    const durationSec = 8;
    const fadeSamples = Math.floor(sr * 0.6);
    const totalLen = sr * durationSec;
    const rawLen = totalLen + fadeSamples;
    const buf = ctx.createBuffer(2, totalLen, sr);

    for (let ch = 0; ch < 2; ch += 1) {
      const raw = new Float32Array(rawLen);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < rawLen; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.036;
        b6 = white * 0.115926;
      }
      const out = buf.getChannelData(ch);
      for (let i = 0; i < totalLen; i += 1) {
        out[i] = raw[i];
      }
      for (let i = 0; i < fadeSamples; i += 1) {
        const t = i / fadeSamples;
        const fadeOut = Math.cos(t * Math.PI * 0.5);
        const fadeIn = Math.sin(t * Math.PI * 0.5);
        out[i] = raw[i] * fadeIn + raw[totalLen + i] * fadeOut;
      }
    }
    this.pinkNoiseBuffer = buf;
    return buf;
  }

  getBrownNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.brownNoiseBuffer && this.brownNoiseBuffer.sampleRate === ctx.sampleRate) {
      return this.brownNoiseBuffer;
    }
    const sr = ctx.sampleRate;
    const durationSec = 8;
    const fadeSamples = Math.floor(sr * 0.8);
    const totalLen = sr * durationSec;
    const rawLen = totalLen + fadeSamples;
    const buf = ctx.createBuffer(2, totalLen, sr);

    for (let ch = 0; ch < 2; ch += 1) {
      const raw = new Float32Array(rawLen);
      let last = 0;
      for (let i = 0; i < rawLen; i += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.02 * white) / 1.02;
        raw[i] = last * 0.7;
      }
      const out = buf.getChannelData(ch);
      for (let i = 0; i < totalLen; i += 1) {
        out[i] = raw[i];
      }
      for (let i = 0; i < fadeSamples; i += 1) {
        const t = i / fadeSamples;
        const fadeOut = Math.cos(t * Math.PI * 0.5);
        const fadeIn = Math.sin(t * Math.PI * 0.5);
        out[i] = raw[i] * fadeIn + raw[totalLen + i] * fadeOut;
      }
    }
    this.brownNoiseBuffer = buf;
    return buf;
  }

  loadRecording(ctx: AudioContext, url: string): Promise<AudioBuffer> {
    const cached = this.recordingCache.get(url);
    if (cached) return cached;
    const pending = fetch(url, { signal: AbortSignal.timeout(8_000) })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Audio asset unavailable: ${url}`);
        return ctx.decodeAudioData(await response.arrayBuffer());
      })
      .catch((err) => {
        this.recordingCache.delete(url);
        throw err;
      });
    this.recordingCache.set(url, pending);
    return pending;
  }
}
