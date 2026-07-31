"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";

import { AudioCapture } from "../lib/audio-capture";
import {
  DEFAULT_VOICE_CONFIG,
  languageLabel,
  type VoiceSessionConfig,
} from "../lib/languages";
import {
  assistantPlan,
  playAudioBlob,
  synthesizeSpeech,
  translateUtterance,
  warmVoiceBackend,
} from "../lib/voice-api";
import {
  applyAssistantActions,
  applyVoiceCommand,
  formatActiveMode,
  formatActivePair,
  inferSettingsFromTranscript,
  isSettingsIntent,
  loadVoiceConfig,
  normalizeVoiceConfig,
  saveVoiceConfig,
  type AssistantPlan,
} from "../lib/voice-settings";
import {
  initialSession,
  sessionReducer,
  type TranslationTurn,
} from "../model/session";

const PLAYBACK_COOLDOWN_MS = 250;

function createTurn(
  transcript: string,
  translated: string,
  sourceLanguage: string,
  targetLanguage: string,
): TranslationTurn {
  return {
    id: `turn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    sourceLanguage: languageLabel(sourceLanguage),
    targetLanguage: languageLabel(targetLanguage),
    source: transcript,
    translation: translated,
  };
}

function createSettingsTurn(message: string, config: VoiceSessionConfig): TranslationTurn {
  return {
    id: `settings-${Date.now()}`,
    sourceLanguage: config.oneWay ? "单向传译" : "系统",
    targetLanguage: formatActiveMode(config),
    source: message,
    translation: config.oneWay
      ? `仅播放${languageLabel(config.voiceLanguage)}，另一方向只显示文字`
      : `当前语言对：${formatActivePair(config)}`,
  };
}

async function resolveSettingsPlan(
  transcript: string,
  config: VoiceSessionConfig,
): Promise<AssistantPlan | null> {
  const localPlan = inferSettingsFromTranscript(transcript, config);
  if (localPlan) return localPlan;

  try {
    const remotePlan = await assistantPlan(transcript, config);
    if (isSettingsIntent(remotePlan)) {
      return remotePlan;
    }
  } catch {
    // Fall back to normal translation when assistant planning is unavailable.
  }

  return null;
}

export function useVoiceSession() {
  const [state, dispatch] = useReducer(sessionReducer, initialSession);
  const [statusMessage, setStatusMessage] = useState("轻触开始");
  const [hintMessage, setHintMessage] = useState<string | null>(null);
  const [voiceConfig, setVoiceConfig] = useState<VoiceSessionConfig>(
    DEFAULT_VOICE_CONFIG,
  );
  const configRef = useRef<VoiceSessionConfig>(DEFAULT_VOICE_CONFIG);
  const captureRef = useRef<AudioCapture | null>(null);
  const runningRef = useRef(false);

  useEffect(() => {
    const saved = loadVoiceConfig(DEFAULT_VOICE_CONFIG);
    configRef.current = saved;
    setVoiceConfig(saved);
  }, []);

  const updateConfig = useCallback((next: VoiceSessionConfig) => {
    const normalized = normalizeVoiceConfig(next);
    configRef.current = normalized;
    setVoiceConfig(normalized);
    saveVoiceConfig(normalized);
  }, []);

  const stopCapture = useCallback(() => {
    captureRef.current?.stop();
    captureRef.current = null;
    runningRef.current = false;
  }, []);

  const applySettingsChange = useCallback(
    async (
      plan: AssistantPlan,
      capture: AudioCapture,
    ): Promise<string> => {
      if (plan.command) {
        const { config, message } = applyVoiceCommand(
          configRef.current,
          plan.command,
        );
        updateConfig(config);
        dispatch({
          type: "ADD_TURN",
          turn: createSettingsTurn(message, config),
        });
        return message;
      }

      const next = applyAssistantActions(configRef.current, plan.actions);
      updateConfig(next);

      const message =
        plan.reply ||
        `已切换为${formatActivePair(next)}，请继续说话。`;

      dispatch({
        type: "ADD_TURN",
        turn: createSettingsTurn(message, next),
      });

      if (message.trim()) {
        dispatch({ type: "PLAYING" });
        setStatusMessage("设置已更新");
        setHintMessage(message);
        capture.setSpeaking(true);
        try {
          const audioBlob = await synthesizeSpeech(message, "mandarin");
          await playAudioBlob(audioBlob);
        } finally {
          capture.setSpeaking(false);
        }
      }

      return `当前为${formatActivePair(next)}，请继续说话。`;
    },
    [updateConfig],
  );

  const handleUtterance = useCallback(async (blob: Blob) => {
    const capture = captureRef.current;
    if (!capture || !runningRef.current) return;

    capture.setBusy(true);
    dispatch({ type: "PROCESSING" });
    setStatusMessage("正在识别");
    setHintMessage("请稍候，系统正在理解你的发言。");

    let completionHint = `当前为${formatActiveMode(configRef.current)}，请继续说话。`;

    try {
      const data = await translateUtterance(blob, configRef.current);

      if (data.command) {
        if (data.command === "stop") {
          stopCapture();
          dispatch({ type: "END" });
          setStatusMessage("已暂停聆听");
          setHintMessage("再次点击中央按钮恢复。");
          return;
        }

        if (data.command === "start") {
          setStatusMessage("正在聆听");
          setHintMessage("好的，继续聆听。");
          return;
        }

        completionHint = await applySettingsChange(
          {
            transcript: data.transcript,
            intent: "update_settings",
            reply: "",
            actions: {},
            command: data.command,
          },
          capture,
        );
        return;
      }

      const settingsPlan = await resolveSettingsPlan(
        data.transcript,
        configRef.current,
      );

      if (settingsPlan) {
        completionHint = await applySettingsChange(settingsPlan, capture);
        return;
      }

      const source = data.source_language;
      const target = data.target_language;
      dispatch({
        type: "ADD_TURN",
        turn: createTurn(
          data.transcript,
          data.translated,
          source,
          target,
        ),
      });
      setStatusMessage("翻译完成");
      setHintMessage("正在准备语音播放…");

      if (!data.should_speak) {
        if (data.wechat_delivery === "sent") {
          completionHint = `已将${languageLabel(source)}内容翻译成${languageLabel(target)}并发送到企业微信。`;
        } else if (data.wechat_delivery === "failed") {
          completionHint =
            "翻译已完成，但企业微信发送失败，请检查 Webhook 配置。";
        } else if (configRef.current.oneWay) {
          completionHint = `单向传译：${languageLabel(source)}内容已翻译，未播放${languageLabel(target)}语音。`;
        } else {
          completionHint =
            "已完成文字翻译。如需企业微信通知，请在后端配置 Webhook。";
        }
        return;
      }

      dispatch({ type: "PLAYING" });
      setStatusMessage("正在播放译音");
      setHintMessage(`${languageLabel(source)} ⇄ ${languageLabel(target)}`);

      capture.setSpeaking(true);
      const audioBlob = await synthesizeSpeech(data.translated, target);
      await playAudioBlob(audioBlob);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "语音处理失败，请稍后重试。";
      dispatch({ type: "ERROR", message });
      setStatusMessage("处理失败");
      setHintMessage(message);
      await new Promise((resolve) => setTimeout(resolve, 1800));
    } finally {
      capture.setSpeaking(false);
      capture.setBusy(false);
      capture.setCooldownUntil(performance.now() + PLAYBACK_COOLDOWN_MS);

      if (runningRef.current) {
        dispatch({ type: "ACTIVATE" });
        setStatusMessage("正在聆听");
        setHintMessage(completionHint);
      }
    }
  }, [applySettingsChange, stopCapture]);

  const start = useCallback(async () => {
    if (runningRef.current) return;

    dispatch({ type: "START" });
    setStatusMessage("正在连接麦克风");
    setHintMessage("请允许浏览器访问麦克风。");

    const capture = new AudioCapture({
      onUtterance: (blob) => {
        void handleUtterance(blob);
      },
    });

    try {
      captureRef.current = capture;
      runningRef.current = true;
      await capture.start();
      void warmVoiceBackend();
      dispatch({ type: "ACTIVATE" });
      setStatusMessage("正在聆听");
      setHintMessage(
        `当前为${formatActiveMode(configRef.current)}。可说「开启单向传译，只传译英语」切换模式。`,
      );
    } catch (error) {
      stopCapture();
      runningRef.current = false;
      const message =
        error instanceof Error
          ? `无法使用麦克风：${error.message}`
          : "无法使用麦克风。";
      dispatch({ type: "FALLBACK", message });
      setStatusMessage("无法开始");
      setHintMessage(message);
    }
  }, [handleUtterance, stopCapture]);

  const end = useCallback(() => {
    stopCapture();
    dispatch({ type: "END" });
    setStatusMessage("轻触开始");
    setHintMessage(null);
  }, [stopCapture]);

  const toggle = useCallback(() => {
    if (runningRef.current) {
      end();
      return;
    }

    void start();
  }, [end, start]);

  useEffect(() => () => stopCapture(), [stopCapture]);

  return useMemo(
    () => ({
      state,
      latestTurn: state.turns.at(-1),
      statusMessage,
      hintMessage: hintMessage ?? state.notice,
      voiceConfig,
      toggle,
    }),
    [hintMessage, state, statusMessage, toggle, voiceConfig],
  );
}
