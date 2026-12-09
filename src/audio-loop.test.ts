import { describe, expect, it } from "vitest";
import { createSeamlessLoopBuffer } from "./use-pond-audio";

function fakeAudioBuffer(channels: Float32Array[], sampleRate = 48000): AudioBuffer {
  const length = channels[0].length;
  return {
    numberOfChannels: channels.length,
    sampleRate,
    length,
    duration: length / sampleRate,
    getChannelData: (index: number) => channels[index],
  } as unknown as AudioBuffer;
}

function fakeContext() {
  return {
    createBuffer: (channels: number, length: number, sampleRate: number) =>
      fakeAudioBuffer(Array.from({ length: channels }, () => new Float32Array(length)), sampleRate),
  };
}

describe("createSeamlessLoopBuffer", () => {
  it("eliminates loop boundary step discontinuities with equal-power crossfade", () => {
    const sampleRate = 1000, length = 10_000;
    const left = new Float32Array(length), right = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      // Deliberate phase mismatch + DC offset jump at start vs end
      left[i] = Math.sin(i * 0.037) * 0.15 + (i / length) * 0.45;
      right[i] = Math.cos(i * 0.053) * 0.15 - (i / length) * 0.4;
    }
    const raw = fakeAudioBuffer([left, right], sampleRate);
    expect(Math.abs(left[0] - left[length - 1])).toBeGreaterThan(0.15);

    const looped = createSeamlessLoopBuffer(fakeContext(), raw, 1.2);
    expect(looped.length).toBe(length - 1200);
    const outL = looped.getChannelData(0), outR = looped.getChannelData(1);

    // Sample 0 equals src[outLength], which is directly continuous with src[outLength - 1]
    const seamStepL = Math.abs(outL[0] - outL[looped.length - 1]);
    const seamStepR = Math.abs(outR[0] - outR[looped.length - 1]);
    expect(seamStepL).toBeLessThan(0.02);
    expect(seamStepR).toBeLessThan(0.02);
  });

  it("preserves steady perceived energy across the equal-power fade window", () => {
    const sampleRate = 1000, length = 8000;
    // Uncorrelated pseudo-noise with uniform RMS across the recording
    let state = 0x12345678;
    const next = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 0xffffffff * 2 - 1; };
    const mono = Float32Array.from({ length }, () => next() * 0.25);
    const looped = createSeamlessLoopBuffer(fakeContext(), fakeAudioBuffer([mono], sampleRate), 1.0);
    const out = looped.getChannelData(0);
    const rms = (from: number, to: number) => {
      let s = 0;
      for (let i = from; i < to; i++) s += out[i] * out[i];
      return Math.sqrt(s / (to - from));
    };
    const fadeRms = rms(0, 1000), bodyRms = rms(2000, 5000);
    expect(Math.abs(fadeRms - bodyRms) / bodyRms).toBeLessThan(0.08);
  });

  it("returns very short buffers unchanged", () => {
    const short = fakeAudioBuffer([new Float32Array([0.1, 0.2, 0.3])], 1000);
    expect(createSeamlessLoopBuffer(fakeContext(), short, 1.2)).toBe(short);
  });
});
