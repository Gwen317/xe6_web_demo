export const TARGET_SAMPLE_RATE = 16_000;

export function cloneSamples(float32Array: Float32Array): Float32Array {
  return new Float32Array(float32Array);
}

export function totalSamples(chunks: Float32Array[]): number {
  return chunks.reduce((sum, chunk) => sum + chunk.length, 0);
}

export function resampleToTargetRate(
  samples: Float32Array,
  inputRate: number,
  outputRate = TARGET_SAMPLE_RATE,
): Float32Array {
  if (inputRate === outputRate) return samples;

  const outputLength = Math.max(
    1,
    Math.round((samples.length * outputRate) / inputRate),
  );
  const output = new Float32Array(outputLength);
  const ratio = inputRate / outputRate;

  for (let index = 0; index < outputLength; index += 1) {
    const srcIndex = index * ratio;
    const sampleIndex = Math.floor(srcIndex);
    const fraction = srcIndex - sampleIndex;
    const current = samples[sampleIndex] ?? 0;
    const next = samples[sampleIndex + 1] ?? current;
    output[index] = current + (next - current) * fraction;
  }

  return output;
}

export function mergeChunks(chunks: Float32Array[]): Float32Array {
  const length = totalSamples(chunks);
  const merged = new Float32Array(length);
  let offset = 0;

  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  return merged;
}

export function floatTo16BitWav(
  samples: Float32Array,
  sampleRate: number,
): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  const writeString = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index += 1) {
      view.setUint8(offset + index, value.charCodeAt(index));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let index = 0; index < samples.length; index += 1, offset += 2) {
    const value = Math.max(-1, Math.min(1, samples[index] ?? 0));
    view.setInt16(
      offset,
      value < 0 ? value * 0x8000 : value * 0x7fff,
      true,
    );
  }

  return new Blob([buffer], { type: "audio/wav" });
}
