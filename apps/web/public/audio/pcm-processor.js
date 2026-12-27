/**
 * AudioWorkletProcessor that downsamples microphone Float32 input to
 * 16 kHz mono linear16 PCM and emits ~100 ms (1,600 samples / 3,200 bytes) frames.
 */
class Pcm16kProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    this.frameSamples = 1600; // 100 ms
    this.outBuffer = new Int16Array(this.frameSamples);
    this.outIndex = 0;
    this.phase = 0;
    this.port.onmessage = (event) => {
      if (event.data === "flush" && this.outIndex > 0) {
        const tail = this.outBuffer.slice(0, this.outIndex);
        this.port.postMessage(tail.buffer, [tail.buffer]);
        this.outIndex = 0;
      }
    };
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel || channel.length === 0) return true;

    const ratio = sampleRate / this.targetRate;
    let pos = this.phase;
    while (pos < channel.length) {
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const s0 = channel[idx];
      const s1 = idx + 1 < channel.length ? channel[idx + 1] : s0;
      const sample = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
      this.outBuffer[this.outIndex++] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;

      if (this.outIndex >= this.frameSamples) {
        const copy = this.outBuffer.slice(0);
        this.port.postMessage(copy.buffer, [copy.buffer]);
        this.outIndex = 0;
      }
      pos += ratio;
    }
    this.phase = pos - channel.length;
    return true;
  }
}

registerProcessor("pcm-16k-processor", Pcm16kProcessor);
