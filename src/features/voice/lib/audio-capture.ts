import {
  cloneSamples,
  floatTo16BitWav,
  mergeChunks,
  resampleToTargetRate,
  TARGET_SAMPLE_RATE,
  totalSamples,
} from "./audio-utils";

export type AudioCaptureOptions = {
  rmsThreshold?: number;
  silenceToEndMs?: number;
  minUtteranceMs?: number;
  maxUtteranceMs?: number;
  preRollMs?: number;
  onVoiceLevel?: (level: number) => void;
  onUtterance: (blob: Blob) => void;
};

type ResolvedAudioCaptureOptions = {
  rmsThreshold: number;
  silenceToEndMs: number;
  minUtteranceMs: number;
  maxUtteranceMs: number;
  preRollMs: number;
  onVoiceLevel: (level: number) => void;
  onUtterance: (blob: Blob) => void;
};

const DEFAULT_OPTIONS = {
  rmsThreshold: 0.035,
  silenceToEndMs: 550,
  minUtteranceMs: 400,
  maxUtteranceMs: 15_000,
  preRollMs: 300,
  onVoiceLevel: () => undefined,
};

export class AudioCapture {
  private readonly options: ResolvedAudioCaptureOptions;

  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private processor: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;
  private preRoll: Float32Array[] = [];
  private utterance: Float32Array[] = [];
  private recording = false;
  private voiceStartedAt = 0;
  private lastVoiceAt = 0;
  private running = false;
  private paused = false;
  private speaking = false;
  private busy = false;
  private cooldownUntil = 0;

  constructor(options: AudioCaptureOptions) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  get isRunning(): boolean {
    return this.running;
  }

  setBusy(value: boolean): void {
    this.busy = value;
  }

  setSpeaking(value: boolean): void {
    this.speaking = value;
  }

  setCooldownUntil(timestamp: number): void {
    this.cooldownUntil = timestamp;
  }

  async start(): Promise<void> {
    if (this.running) return;

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });

    this.audioContext = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
    await this.audioContext.resume();

    const source = this.audioContext.createMediaStreamSource(this.stream);
    this.processor = this.audioContext.createScriptProcessor(2048, 1, 1);
    this.silentGain = this.audioContext.createGain();
    this.silentGain.gain.value = 0;

    source.connect(this.processor);
    this.processor.connect(this.silentGain);
    this.silentGain.connect(this.audioContext.destination);
    this.processor.onaudioprocess = (event) => this.handleAudioFrame(event);

    this.running = true;
    this.paused = false;
    this.preRoll = [];
    this.utterance = [];
    this.recording = false;
  }

  stop(): void {
    this.running = false;
    this.paused = false;
    this.busy = false;
    this.speaking = false;
    this.recording = false;
    this.preRoll = [];
    this.utterance = [];

    if (this.processor) {
      this.processor.onaudioprocess = null;
      this.processor.disconnect();
      this.processor = null;
    }

    if (this.silentGain) {
      this.silentGain.disconnect();
      this.silentGain = null;
    }

    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }

    if (this.audioContext) {
      void this.audioContext.close();
      this.audioContext = null;
    }

    this.options.onVoiceLevel?.(0);
  }

  private trimPreRoll(sampleRate: number): void {
    const maxSamples = Math.round((sampleRate * this.options.preRollMs) / 1000);
    let count = totalSamples(this.preRoll);

    while (this.preRoll.length > 1 && count > maxSamples) {
      count -= this.preRoll[0]?.length ?? 0;
      this.preRoll.shift();
    }
  }

  private beginUtterance(now: number): void {
    if (!this.running || this.paused || this.busy || this.speaking || this.recording) {
      return;
    }

    this.recording = true;
    this.voiceStartedAt = now;
    this.lastVoiceAt = now;
    this.utterance = this.preRoll.map(cloneSamples);
    this.preRoll = [];
  }

  private finishUtterance(): void {
    if (!this.recording || !this.audioContext) return;

    this.recording = false;
    const samples = mergeChunks(this.utterance);
    this.utterance = [];

    if (samples.length === 0) return;

    const resampled = resampleToTargetRate(
      samples,
      this.audioContext.sampleRate,
    );
    const wav = floatTo16BitWav(resampled, TARGET_SAMPLE_RATE);

    if (wav.size <= 44) return;
    this.options.onUtterance(wav);
  }

  private handleAudioFrame(event: AudioProcessingEvent): void {
    if (!this.running || !this.audioContext) return;

    const samples = event.inputBuffer.getChannelData(0);
    const chunk = cloneSamples(samples);
    const now = performance.now();

    let sum = 0;
    for (const value of samples) sum += value * value;
    const rms = Math.sqrt(sum / samples.length);
    this.options.onVoiceLevel?.(Math.min(1, rms / 0.16));

    const canListen =
      !this.paused &&
      !this.busy &&
      !this.speaking &&
      now >= this.cooldownUntil;

    if (!canListen) {
      this.preRoll = [];
      return;
    }

    if (!this.recording) {
      this.preRoll.push(chunk);
      this.trimPreRoll(this.audioContext.sampleRate);
      if (rms >= this.options.rmsThreshold) {
        this.beginUtterance(now);
      }
      return;
    }

    this.utterance.push(chunk);
    if (rms >= this.options.rmsThreshold) {
      this.lastVoiceAt = now;
    }

    const duration = now - this.voiceStartedAt;
    const silence = now - this.lastVoiceAt;

    if (
      (duration >= this.options.minUtteranceMs &&
        silence >= this.options.silenceToEndMs) ||
      duration >= this.options.maxUtteranceMs
    ) {
      this.finishUtterance();
    }
  }
}
