"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";

import { classifyIntentByRule, type IntentResult } from "../model/intent";
import { initialSession, sessionReducer, type TranslationTurn } from "../model/session";

type CaptureMode = "intent" | "turn";

type AsrResponse = { transcript: string; language: "zh-CN" | "en-US" };
type TranslationResponse = {
  translation: string;
  sourceLanguage: "zh-CN" | "en-US";
  targetLanguage: "zh-CN" | "en-US";
};
type TtsResponse = { audioBase64: string; mimeType: string };

const PCM_SAMPLE_RATE = 16_000;
const SILENCE_THRESHOLD = 0.015;
const SILENCE_DURATION = 700;
const MAX_CAPTURE_DURATION = 20_000;

function apiError(payload: unknown) {
  if (
    payload &&
    typeof payload === "object" &&
    "error" in payload &&
    payload.error &&
    typeof payload.error === "object" &&
    "message" in payload.error &&
    typeof payload.error.message === "string"
  ) {
    return payload.error.message;
  }
  return "语音服务暂时不可用。";
}

async function postJson<T>(url: string, payload: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const body = (await response.json()) as T;
  if (!response.ok) throw new Error(apiError(body));
  return body;
}

async function decodeToPcm(blob: Blob) {
  const audioContext = new AudioContext();
  try {
    const source = await audioContext.decodeAudioData(await blob.arrayBuffer());
    const outputLength = Math.ceil(source.duration * PCM_SAMPLE_RATE);
    const pcm = new Int16Array(outputLength);
    const channels = Array.from({ length: source.numberOfChannels }, (_, index) => source.getChannelData(index));
    for (let outputIndex = 0; outputIndex < outputLength; outputIndex += 1) {
      const sourceIndex = Math.min(
        Math.floor((outputIndex * source.sampleRate) / PCM_SAMPLE_RATE),
        source.length - 1,
      );
      const sample = channels.reduce((sum, channel) => sum + channel[sourceIndex], 0) / channels.length;
      pcm[outputIndex] = Math.max(-1, Math.min(1, sample)) * 0x7fff;
    }
    return new Blob([pcm.buffer], { type: "audio/pcm" });
  } finally {
    await audioContext.close();
  }
}

async function transcribe(blob: Blob) {
  const form = new FormData();
  form.append("audio", await decodeToPcm(blob), "speech.pcm");
  form.append("sampleRate", String(PCM_SAMPLE_RATE));
  const response = await fetch("/api/asr", { method: "POST", body: form });
  const body = (await response.json()) as AsrResponse;
  if (!response.ok) throw new Error(apiError(body));
  return body;
}

function base64ToBlob(base64: string, mimeType: string) {
  const bytes = atob(base64);
  const values = new Uint8Array(bytes.length);
  for (let index = 0; index < bytes.length; index += 1) values[index] = bytes.charCodeAt(index);
  return new Blob([values], { type: mimeType });
}

async function playSpeech(audio: TtsResponse) {
  const url = URL.createObjectURL(base64ToBlob(audio.audioBase64, audio.mimeType));
  const element = new Audio(url);
  try {
    await element.play();
    await new Promise<void>((resolve) => {
      element.addEventListener("ended", () => resolve(), { once: true });
      element.addEventListener("error", () => resolve(), { once: true });
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function newTurnId() {
  return globalThis.crypto?.randomUUID?.() ?? `turn-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function useVoiceSession() {
  const [state, dispatch] = useReducer(sessionReducer, initialSession);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const captureToken = useRef(0);
  const phase = useRef(state.phase);
  const resumeCapture = useRef<(mode: CaptureMode) => void>(() => undefined);

  useEffect(() => {
    phase.current = state.phase;
  }, [state.phase]);

  const stopMedia = useCallback(() => {
    captureToken.current += 1;
    if (recorder.current?.state === "recording") recorder.current.stop();
    recorder.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }, []);

  const handleIntent = useCallback(async (transcript: string, token: number) => {
    const result = await postJson<IntentResult>("/api/intent", { text: transcript });
    if (token !== captureToken.current) return;
    if (result.intent === "start_session") {
      dispatch({ type: "ACTIVATE", message: result.response });
      queueMicrotask(() => resumeCapture.current("turn"));
      return;
    }
    if (result.intent === "end_session") {
      dispatch({ type: "ASSISTANT_REPLY", message: result.response });
      queueMicrotask(() => resumeCapture.current("intent"));
      return;
    }
    dispatch({ type: "ASSISTANT_REPLY", message: result.response });
    queueMicrotask(() => resumeCapture.current("intent"));
  }, []);

  const handleTurn = useCallback(async (asr: AsrResponse, token: number) => {
    const exitIntent = classifyIntentByRule(asr.transcript);
    if (exitIntent?.intent === "end_session") {
      stopMedia();
      dispatch({ type: "END" });
      return;
    }
    dispatch({ type: "TURN_STARTED" });
    const translated = await postJson<TranslationResponse>("/api/translate", {
      text: asr.transcript,
      sourceLanguage: asr.language,
    });
    if (token !== captureToken.current) return;
    const turn: TranslationTurn = {
      id: newTurnId(),
      sourceLanguage: translated.sourceLanguage === "en-US" ? "EN" : "中文",
      targetLanguage: translated.targetLanguage === "en-US" ? "EN" : "中文",
      source: asr.transcript,
      translation: translated.translation,
    };
    dispatch({ type: "ADD_TURN", turn });
    try {
      const audio = await postJson<TtsResponse>("/api/tts", {
        text: translated.translation,
        language: translated.targetLanguage,
      });
      if (token === captureToken.current) await playSpeech(audio);
    } catch {
      if (token === captureToken.current) dispatch({ type: "FAILURE", message: "译文已显示，但语音播报失败。" });
    }
    if (token === captureToken.current) {
      dispatch({ type: "TURN_COMPLETE" });
      resumeCapture.current("turn");
    }
  }, [stopMedia]);

  const processAudio = useCallback(async (audio: Blob, mode: CaptureMode, token: number) => {
    try {
      const asr = await transcribe(audio);
      if (token !== captureToken.current || !asr.transcript.trim()) return;
      if (mode === "intent") await handleIntent(asr.transcript, token);
      else await handleTurn(asr, token);
    } catch {
      if (token === captureToken.current) {
        dispatch({ type: "FAILURE", message: "没有识别到有效语音，请再说一次。" });
        resumeCapture.current(mode);
      }
    }
  }, [handleIntent, handleTurn]);

  const startCapture = useCallback((mode: CaptureMode) => {
    const activeStream = stream.current;
    if (!activeStream || captureToken.current === 0) return;
    if (typeof MediaRecorder === "undefined") {
      dispatch({ type: "FAILURE", message: "当前浏览器不支持语音采集。" });
      return;
    }
    const token = captureToken.current;
    const chunks: BlobPart[] = [];
    const preferredMime = "audio/webm;codecs=opus";
    const mediaRecorder = new MediaRecorder(
      activeStream,
      MediaRecorder.isTypeSupported(preferredMime) ? { mimeType: preferredMime } : undefined,
    );
    recorder.current = mediaRecorder;
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    const source = context.createMediaStreamSource(activeStream);
    source.connect(analyser);
    analyser.fftSize = 1024;
    const samples = new Uint8Array(analyser.fftSize);
    let started = false;
    let quietSince = 0;
    let animationFrame = 0;
    const timeout = window.setTimeout(() => {
      if (mediaRecorder.state === "recording") mediaRecorder.stop();
    }, MAX_CAPTURE_DURATION);
    const monitor = () => {
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const value of samples) sum += Math.abs(value - 128) / 128;
      const volume = sum / samples.length;
      if (volume > SILENCE_THRESHOLD) {
        started = true;
        quietSince = 0;
      } else if (started) {
        quietSince ||= Date.now();
        if (Date.now() - quietSince >= SILENCE_DURATION && mediaRecorder.state === "recording") {
          mediaRecorder.stop();
          return;
        }
      }
      animationFrame = requestAnimationFrame(monitor);
    };
    mediaRecorder.ondataavailable = (event) => {
      if (event.data.size) chunks.push(event.data);
    };
    mediaRecorder.onstop = () => {
      window.clearTimeout(timeout);
      cancelAnimationFrame(animationFrame);
      source.disconnect();
      void context.close();
      recorder.current = null;
      if (token === captureToken.current && chunks.length && started) {
        void processAudio(new Blob(chunks, { type: mediaRecorder.mimeType }), mode, token);
      } else if (token === captureToken.current) {
        dispatch({ type: "FAILURE", message: "没有听清，请靠近麦克风再说一次。" });
        resumeCapture.current(mode);
      }
    };
    mediaRecorder.start();
    monitor();
  }, [processAudio]);

  useEffect(() => {
    resumeCapture.current = startCapture;
  }, [startCapture]);

  const start = useCallback(async () => {
    stopMedia();
    captureToken.current += 1;
    const token = captureToken.current;
    dispatch({ type: "START" });
    if (!navigator.mediaDevices?.getUserMedia) {
      dispatch({ type: "FAILURE", message: "当前浏览器无法访问麦克风。" });
      return;
    }
    try {
      const microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (token !== captureToken.current) {
        microphone.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = microphone;
      startCapture("intent");
    } catch {
      if (token === captureToken.current) {
        dispatch({ type: "FAILURE", message: "未获得麦克风权限，请允许后重试。" });
      }
    }
  }, [startCapture, stopMedia]);

  const end = useCallback(() => {
    stopMedia();
    dispatch({ type: "END" });
  }, [stopMedia]);

  const toggle = useCallback(() => {
    if (phase.current === "idle") void start();
    else end();
  }, [end, start]);

  useEffect(() => stopMedia, [stopMedia]);

  return useMemo(
    () => ({ state, latestTurn: state.turns.at(-1), toggle }),
    [state, toggle],
  );
}
