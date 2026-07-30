"use client";

import {
  ArrowRight,
  Check,
  Play,
  Trash,
  X,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";

import styles from "../voice.module.css";
import { OptionWheel } from "./option-wheel";

const SETTINGS_ITEMS = [
  {
    id: "quota",
    label: "个人额度",
    value: "482 分钟可用",
    description: "本月语音翻译额度",
  },
  {
    id: "delivery",
    label: "翻译发送",
    value: "自动发送",
    description: "停顿后直接播报译文",
  },
  {
    id: "language",
    label: "语言与方言",
    value: "自动识别",
    description: "中文 / English",
  },
  {
    id: "voice",
    label: "音色设置",
    value: "自然 · 中性",
    description: "译文语音的音色与语速",
  },
  {
    id: "audio",
    label: "音频设备",
    value: "系统默认",
    description: "麦克风与扬声器",
  },
  {
    id: "subtitle",
    label: "字幕显示",
    value: "双语字幕",
    description: "原文与译文同时显示",
  },
  {
    id: "history",
    label: "历史记录",
    value: "当前设备",
    description: "查看与管理翻译会话",
  },
  {
    id: "privacy",
    label: "隐私与数据",
    value: "本地优先",
    description: "录音、字幕与数据保留",
  },
  {
    id: "about",
    label: "关于我们",
    value: "Lingow Preview",
    description: "产品信息与服务支持",
  },
] as const;

type SettingId = (typeof SETTINGS_ITEMS)[number]["id"];

function SegmentControl({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className={styles.settingControlGroup}>
      <span className={styles.settingControlLabel}>{label}</span>
      <div aria-label={label} className={styles.segmentControl} role="group">
        {options.map((option) => (
          <button
            aria-pressed={option === value}
            className={option === value ? styles.segmentActive : ""}
            key={option}
            onClick={() => onChange(option)}
            type="button"
          >
            {option}
          </button>
        ))}
      </div>
    </div>
  );
}

function ToggleRow({
  checked,
  description,
  label,
  onChange,
}: {
  checked: boolean;
  description: string;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className={styles.settingRow}>
      <div>
        <strong>{label}</strong>
        <span>{description}</span>
      </div>
      <button
        aria-label={label}
        aria-pressed={checked}
        className={`${styles.settingToggle} ${checked ? styles.settingToggleActive : ""}`}
        onClick={() => onChange(!checked)}
        type="button"
      >
        <span />
      </button>
    </div>
  );
}

function SelectRow({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className={styles.settingSelectRow}>
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
    </label>
  );
}

function SettingsDetail({ selectedId }: { selectedId: SettingId }) {
  const [delivery, setDelivery] = useState("自动");
  const [sourceLanguage, setSourceLanguage] = useState("自动识别");
  const [targetLanguage, setTargetLanguage] = useState("English");
  const [voice, setVoice] = useState("自然");
  const [speed, setSpeed] = useState(1);
  const [originalSubtitle, setOriginalSubtitle] = useState(true);
  const [translatedSubtitle, setTranslatedSubtitle] = useState(true);
  const [localHistory, setLocalHistory] = useState(true);

  switch (selectedId) {
    case "quota":
      return (
        <div className={styles.quotaView}>
          <div className={styles.quotaValue}>
            <strong>482</strong>
            <span>分钟可用</span>
          </div>
          <div className={styles.quotaTrack}>
            <motion.span
              animate={{ width: "80.3%" }}
              initial={{ width: 0 }}
              transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
            />
          </div>
          <div className={styles.quotaMeta}>
            <span>已使用 118 分钟</span>
            <span>每月 600 分钟</span>
          </div>
        </div>
      );
    case "delivery":
      return (
        <>
          <SegmentControl
            label="发送方式"
            onChange={setDelivery}
            options={["自动", "手动"]}
            value={delivery}
          />
          <ToggleRow
            checked={true}
            description="一句话结束后立即朗读译文"
            label="自动播报"
            onChange={() => undefined}
          />
        </>
      );
    case "language":
      return (
        <div className={styles.settingRows}>
          <SelectRow
            label="我说的语言"
            onChange={setSourceLanguage}
            options={["自动识别", "中文（普通话）", "粤语", "English"]}
            value={sourceLanguage}
          />
          <SelectRow
            label="翻译为"
            onChange={setTargetLanguage}
            options={["English", "中文（普通话）", "日本語", "한국어"]}
            value={targetLanguage}
          />
        </div>
      );
    case "voice":
      return (
        <>
          <SegmentControl
            label="音色"
            onChange={setVoice}
            options={["自然", "沉稳", "清晰"]}
            value={voice}
          />
          <div className={styles.rangeControl}>
            <div>
              <span>语速</span>
              <strong>{speed.toFixed(1)}×</strong>
            </div>
            <input
              aria-label="语速"
              max="1.3"
              min="0.7"
              onChange={(event) => setSpeed(Number(event.target.value))}
              step="0.1"
              type="range"
              value={speed}
            />
          </div>
          <button className={styles.inlineAction} type="button">
            <Play aria-hidden="true" size={16} weight="fill" />
            试听当前音色
          </button>
        </>
      );
    case "audio":
      return (
        <div className={styles.settingRows}>
          <SelectRow
            label="麦克风"
            onChange={() => undefined}
            options={["系统默认麦克风", "Lingow Device"]}
            value="系统默认麦克风"
          />
          <SelectRow
            label="扬声器"
            onChange={() => undefined}
            options={["系统默认扬声器", "Lingow Device"]}
            value="系统默认扬声器"
          />
        </div>
      );
    case "subtitle":
      return (
        <div className={styles.settingRows}>
          <ToggleRow
            checked={originalSubtitle}
            description="保留说话者的原始语言"
            label="显示原文"
            onChange={setOriginalSubtitle}
          />
          <ToggleRow
            checked={translatedSubtitle}
            description="显示当前目标语言的译文"
            label="显示译文"
            onChange={setTranslatedSubtitle}
          />
        </div>
      );
    case "history":
      return (
        <div className={styles.historySetting}>
          <div>
            <strong>12</strong>
            <span>次本地会话</span>
          </div>
          <button className={styles.textAction} type="button">
            查看记录
            <ArrowRight aria-hidden="true" size={18} />
          </button>
        </div>
      );
    case "privacy":
      return (
        <div className={styles.settingRows}>
          <ToggleRow
            checked={localHistory}
            description="会话记录只保存在这台设备"
            label="保留本地记录"
            onChange={setLocalHistory}
          />
          <button className={`${styles.textAction} ${styles.dangerAction}`} type="button">
            清除所有本地数据
            <Trash aria-hidden="true" size={17} />
          </button>
        </div>
      );
    case "about":
      return (
        <div className={styles.aboutView}>
          <div className={styles.aboutMark}>l</div>
          <div>
            <strong>Lingow Preview</strong>
            <span>Version 0.1.0</span>
          </div>
          <p>让不同语言的人，在同一张桌前自然交谈。</p>
        </div>
      );
  }
}

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const panelRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const selected = SETTINGS_ITEMS[selectedIndex];

  useEffect(() => {
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
        return;
      }

      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), select:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <motion.div
      animate={{ opacity: 1 }}
      className={styles.settingsLayer}
      exit={{ opacity: 0 }}
      initial={{ opacity: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
    >
      <div aria-hidden="true" className={styles.settingsBackdrop} />
      <motion.aside
        animate={{ x: 0 }}
        aria-label="设置"
        aria-modal="true"
        className={styles.settingsPanel}
        exit={{ x: "-100%" }}
        id="settings-panel"
        initial={{ x: "-100%" }}
        ref={panelRef}
        role="dialog"
        transition={{ duration: 0.62, ease: [0.16, 1, 0.3, 1] }}
      >
        <header className={styles.settingsHeader}>
          <div className={styles.settingsTitle}>
            <span>lingow</span>
            <span aria-hidden="true" />
            <strong>设置</strong>
          </div>
          <button
            aria-label="关闭设置"
            className={styles.iconButton}
            onClick={onClose}
            ref={closeButtonRef}
            type="button"
          >
            <X aria-hidden="true" size={20} weight="regular" />
          </button>
        </header>

        <div className={styles.settingsContent}>
          <section aria-label="设置导航" className={styles.settingsNavigation}>
            <div className={styles.settingsCount}>
              <span>{String(selectedIndex + 1).padStart(2, "0")}</span>
              <i />
              <span>{String(SETTINGS_ITEMS.length).padStart(2, "0")}</span>
            </div>
            <div className={styles.settingsWheelShell}>
              <span aria-hidden="true" className={styles.settingsMarker} />
              <OptionWheel
                blur={0.58}
                curve={0.68}
                fade={0.14}
                fontSize={2.42}
                inset={96}
                items={SETTINGS_ITEMS.map((item) => item.label)}
                onChange={(index) => setSelectedIndex(index)}
                spacing={1.5}
                tilt={7.2}
              />
            </div>
          </section>

          <section aria-live="polite" className={styles.settingsDetail}>
            <AnimatePresence mode="wait">
              <motion.div
                animate={{ opacity: 1, y: 0 }}
                className={styles.settingsDetailInner}
                exit={{ opacity: 0, y: -10 }}
                initial={{ opacity: 0, y: 14 }}
                key={selected.id}
                transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
              >
                <div className={styles.settingsDetailHeading}>
                  <span>{selected.description}</span>
                  <h2>{selected.label}</h2>
                  <p>{selected.value}</p>
                </div>
                <div className={styles.settingsDetailControls}>
                  <SettingsDetail selectedId={selected.id} />
                </div>
              </motion.div>
            </AnimatePresence>
          </section>
        </div>

        <footer className={styles.settingsFooter}>
          <span>Lingow OS</span>
          <span className={styles.settingsSaved}>
            <Check aria-hidden="true" size={12} />
            设置自动保存
          </span>
          <span>Preview 0.1</span>
        </footer>
      </motion.aside>
    </motion.div>
  );
}
