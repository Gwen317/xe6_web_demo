from __future__ import annotations

import base64
import json
import logging
import os
import re
from threading import RLock
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, Literal, Union
from urllib.parse import urlparse

import requests
from dotenv import load_dotenv
from fastapi import Body, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
WECHAT_SETTINGS_PATH = BASE_DIR / "wechat-settings.local.json"
load_dotenv(BASE_DIR / ".env")

DASHSCOPE_API_KEY = os.getenv("DASHSCOPE_API_KEY", "").strip()
DASHSCOPE_API_BASE = os.getenv(
    "DASHSCOPE_API_BASE", "https://dashscope.aliyuncs.com"
).strip().rstrip("/")
ASR_MODEL = os.getenv("DASHSCOPE_ASR_MODEL", "qwen3-asr-flash").strip()
TRANSLATION_MODEL = os.getenv(
    "DASHSCOPE_TRANSLATION_MODEL", "qwen3.6-flash"
).strip()
TTS_MODEL = os.getenv("DASHSCOPE_TTS_MODEL", "cosyvoice-v2").strip()
MANDARIN_VOICE = os.getenv("DASHSCOPE_MANDARIN_VOICE", "longanli").strip()
CANTONESE_VOICE = os.getenv("DASHSCOPE_CANTONESE_VOICE", "longanyue").strip()
ENGLISH_VOICE = os.getenv("DASHSCOPE_ENGLISH_VOICE", "longwan_v2").strip()
DEFAULT_VOICE = os.getenv("DASHSCOPE_DEFAULT_VOICE", ENGLISH_VOICE).strip()
WECHAT_WEBHOOK_URL = os.getenv("WECHAT_WEBHOOK_URL", "").strip()
WECHAT_CORP_ID = os.getenv("WECHAT_CORP_ID", "").strip()
WECHAT_AGENT_ID = os.getenv("WECHAT_AGENT_ID", "").strip()
WECHAT_SECRET = os.getenv("WECHAT_SECRET", "").strip()
WECHAT_TO_USER = os.getenv("WECHAT_TO_USER", "").strip()
WECHAT_API_BASE = os.getenv(
    "WECHAT_API_BASE", "https://qyapi.weixin.qq.com"
).strip().rstrip("/")
_WECHAT_SETTINGS_LOCK = RLock()
REQUEST_TIMEOUT_SECONDS = float(os.getenv("REQUEST_TIMEOUT_SECONDS", "60"))
MAX_AUDIO_BYTES = int(os.getenv("MAX_AUDIO_BYTES", str(8 * 1024 * 1024)))

LanguageCode = Literal[
    "mandarin",
    "cantonese",
    "english",
    "japanese",
    "korean",
    "french",
    "german",
    "spanish",
    "portuguese",
    "italian",
    "russian",
    "arabic",
    "hindi",
    "thai",
    "vietnamese",
    "indonesian",
    "malay",
]

LANGUAGE_PROFILES: dict[str, dict[str, Any]] = {
    "mandarin": {
        "label": "普通话",
        "style": "自然、清晰的标准普通话，使用简体字",
        "asr_codes": frozenset({"zh", "cmn", "mandarin", "zh-cn", "zh_cn", "chinese"}),
        "voice": MANDARIN_VOICE,
    },
    "cantonese": {
        "label": "粤语",
        "style": "自然、地道的香港粤语口语，使用繁体字和常用粤语用词",
        "asr_codes": frozenset({"yue", "cantonese", "zh-yue", "zh_yue"}),
        "voice": CANTONESE_VOICE,
    },
    "english": {
        "label": "英语",
        "style": "natural, fluent English",
        "asr_codes": frozenset({"en", "english", "en-us", "en_us", "en-gb", "en_gb"}),
        "voice": ENGLISH_VOICE,
    },
    "japanese": {
        "label": "日语",
        "style": "自然、地道的日语",
        "asr_codes": frozenset({"ja", "japanese", "jp"}),
        "voice": DEFAULT_VOICE,
    },
    "korean": {
        "label": "韩语",
        "style": "自然、地道的韩语",
        "asr_codes": frozenset({"ko", "korean", "kr"}),
        "voice": DEFAULT_VOICE,
    },
    "french": {
        "label": "法语",
        "style": "natural, fluent French",
        "asr_codes": frozenset({"fr", "french"}),
        "voice": DEFAULT_VOICE,
    },
    "german": {
        "label": "德语",
        "style": "natural, fluent German",
        "asr_codes": frozenset({"de", "german"}),
        "voice": DEFAULT_VOICE,
    },
    "spanish": {
        "label": "西班牙语",
        "style": "natural, fluent Spanish",
        "asr_codes": frozenset({"es", "spanish"}),
        "voice": DEFAULT_VOICE,
    },
    "portuguese": {
        "label": "葡萄牙语",
        "style": "natural, fluent Portuguese",
        "asr_codes": frozenset({"pt", "portuguese"}),
        "voice": DEFAULT_VOICE,
    },
    "italian": {
        "label": "意大利语",
        "style": "natural, fluent Italian",
        "asr_codes": frozenset({"it", "italian"}),
        "voice": DEFAULT_VOICE,
    },
    "russian": {
        "label": "俄语",
        "style": "natural, fluent Russian",
        "asr_codes": frozenset({"ru", "russian"}),
        "voice": DEFAULT_VOICE,
    },
    "arabic": {
        "label": "阿拉伯语",
        "style": "natural, fluent Arabic",
        "asr_codes": frozenset({"ar", "arabic"}),
        "voice": DEFAULT_VOICE,
    },
    "hindi": {
        "label": "印地语",
        "style": "natural, fluent Hindi",
        "asr_codes": frozenset({"hi", "hindi"}),
        "voice": DEFAULT_VOICE,
    },
    "thai": {
        "label": "泰语",
        "style": "自然、地道的泰语",
        "asr_codes": frozenset({"th", "thai"}),
        "voice": DEFAULT_VOICE,
    },
    "vietnamese": {
        "label": "越南语",
        "style": "natural, fluent Vietnamese",
        "asr_codes": frozenset({"vi", "vietnamese"}),
        "voice": DEFAULT_VOICE,
    },
    "indonesian": {
        "label": "印度尼西亚语",
        "style": "natural, fluent Indonesian",
        "asr_codes": frozenset({"id", "indonesian"}),
        "voice": DEFAULT_VOICE,
    },
    "malay": {
        "label": "马来语",
        "style": "natural, fluent Malay",
        "asr_codes": frozenset({"ms", "malay"}),
        "voice": DEFAULT_VOICE,
    },
}

app = FastAPI(title="多语言语音翻译 Demo")
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
logger = logging.getLogger("mandarin_cantonese_voice_demo")


def _require_api_key() -> str:
    if not DASHSCOPE_API_KEY:
        raise HTTPException(
            status_code=500,
            detail="缺少 DASHSCOPE_API_KEY。请参考 README.md 配置阿里云百炼 API Key。",
        )
    return DASHSCOPE_API_KEY


@lru_cache(maxsize=1)
def _http_session() -> requests.Session:
    session = requests.Session()
    session.headers.update(
        {
            "Authorization": f"Bearer {_require_api_key()}",
            "Content-Type": "application/json",
        }
    )
    return session


def _provider_error(response: requests.Response) -> str:
    try:
        payload = response.json()
    except ValueError:
        return f"HTTP {response.status_code}"

    message = payload.get("message") or payload.get("detail")
    error = payload.get("error")
    if isinstance(error, dict):
        message = message or error.get("message")
    code = payload.get("code")
    if message and code:
        return f"{code}: {message}"
    return str(message or code or f"HTTP {response.status_code}")


def _post_json(path: str, payload: dict[str, Any], operation: str) -> dict[str, Any]:
    url = f"{DASHSCOPE_API_BASE}{path}"
    try:
        response = _http_session().post(
            url,
            json=payload,
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail=f"{operation}请求失败：{exc}") from exc

    if not response.ok:
        raise HTTPException(
            status_code=502,
            detail=f"{operation}失败：{_provider_error(response)}",
        )
    try:
        return response.json()
    except ValueError as exc:
        raise HTTPException(status_code=502, detail=f"{operation}返回了无效数据。") from exc


def _message_text(message: dict[str, Any]) -> str:
    content = message.get("content", "")
    if isinstance(content, str):
        return content.strip()
    if isinstance(content, list):
        parts = [
            item.get("text", "")
            for item in content
            if isinstance(item, dict) and isinstance(item.get("text"), str)
        ]
        return "".join(parts).strip()
    return ""


def _first_message(payload: dict[str, Any], operation: str) -> dict[str, Any]:
    try:
        message = payload["choices"][0]["message"]
    except (KeyError, IndexError, TypeError) as exc:
        raise HTTPException(status_code=502, detail=f"{operation}没有返回有效结果。") from exc
    if not isinstance(message, dict):
        raise HTTPException(status_code=502, detail=f"{operation}没有返回有效结果。")
    return message


def _normalize_language(code: str, field_name: str) -> str:
    normalized = code.strip().lower()
    if normalized not in LANGUAGE_PROFILES:
        raise HTTPException(
            status_code=400,
            detail=f"{field_name} 不支持：{code}",
        )
    return normalized


def _language_pair_label(first: str, second: str) -> str:
    return f"{LANGUAGE_PROFILES[first]['label']}与{LANGUAGE_PROFILES[second]['label']}"


def _map_asr_language(raw: str) -> str | None:
    normalized = raw.strip().lower()
    if not normalized:
        return None
    if normalized in LANGUAGE_PROFILES:
        return normalized
    for language, profile in LANGUAGE_PROFILES.items():
        if normalized in profile["asr_codes"]:
            return language
    return None


def _infer_language_from_text(text: str, allowed: tuple[str, str]) -> str | None:
    ascii_letters = sum(1 for char in text if char.isascii() and char.isalpha())
    cjk_chars = sum(1 for char in text if "\u4e00" <= char <= "\u9fff")
    kana_chars = sum(1 for char in text if "\u3040" <= char <= "\u30ff")
    hangul_chars = sum(1 for char in text if "\uac00" <= char <= "\ud7a3")

    if kana_chars and "japanese" in allowed:
        return "japanese"
    if hangul_chars and "korean" in allowed:
        return "korean"
    if ascii_letters > max(cjk_chars, 1) and "english" in allowed:
        return "english"
    if cjk_chars:
        if "mandarin" in allowed:
            return "mandarin"
        if "cantonese" in allowed:
            return "cantonese"
    return None


def _resolve_spoken_language(
    detected_raw: str,
    transcript: str,
    allowed: tuple[str, str],
) -> str:
    mapped = _map_asr_language(detected_raw)
    if mapped in allowed:
        return mapped

    inferred = _infer_language_from_text(transcript, allowed)
    if inferred:
        return inferred

    if mapped:
        raise HTTPException(
            status_code=422,
            detail=(
                f"检测到{LANGUAGE_PROFILES[mapped]['label']}，"
                f"当前会话为{_language_pair_label(*allowed)}互译。"
            ),
        )

    raise HTTPException(
        status_code=422,
        detail=f"无法识别当前语音语言，请使用{_language_pair_label(*allowed)}重试。",
    )


def _other_language(spoken: str, allowed: tuple[str, str]) -> str:
    first, second = allowed
    return second if spoken == first else first


VOICE_COMMANDS: dict[str, tuple[str, ...]] = {
    "stop": ("结束对话", "停止", "退出", "结束", "stop"),
    "start": ("开始对话", "开始", "继续", "start", "continue"),
    "swap": ("交换语言", "切换语言", "swap"),
    "one_way_on": ("单向传译", "开启单向", "单向模式"),
    "one_way_off": ("双向传译", "关闭单向", "双向模式"),
    "to_assistant": ("回到助手", "退出翻译", "助手模式", "找助手"),
}

ASSISTANT_INTENTS = frozenset({
    "chat",
    "enter_translation",
    "exit_translation",
    "update_settings",
    "pause",
    "resume",
})


def _match_voice_command(transcript: str) -> str | None:
    normalized = transcript.strip().lower()
    compact = normalized.replace(" ", "")
    for command, phrases in VOICE_COMMANDS.items():
        for phrase in phrases:
            token = phrase.lower().replace(" ", "")
            if compact == token or normalized == phrase.lower():
                return command
    return None


def _parse_json_object(text: str) -> dict[str, Any]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`")
        if cleaned.startswith("json"):
            cleaned = cleaned[4:].strip()
    payload = json.loads(cleaned)
    if not isinstance(payload, dict):
        raise ValueError("assistant payload must be an object")
    return payload


def _recognize_assistant(audio_content: bytes, context: dict[str, Any]) -> str:
    source = str(context.get("source_language") or "mandarin")
    target = str(context.get("target_language") or "english")
    if source not in LANGUAGE_PROFILES:
        source = "mandarin"
    if target not in LANGUAGE_PROFILES:
        target = "english"
    allowed = (source, target) if source != target else ("mandarin", "english")
    transcript, _ = _recognize(audio_content, allowed)
    return transcript


def _normalize_assistant_actions(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict):
        return {}
    actions: dict[str, Any] = {}
    mode = raw.get("mode")
    if isinstance(mode, str) and mode in {"assistant", "translating"}:
        actions["mode"] = mode
    for key in ("source_language", "target_language", "voice_language"):
        value = raw.get(key)
        if isinstance(value, str) and value in LANGUAGE_PROFILES:
            actions[key] = value
    if "one_way" in raw and raw["one_way"] is not None:
        actions["one_way"] = bool(raw["one_way"])
    return actions


def _language_mention_map() -> dict[str, str]:
    mapping: dict[str, str] = {}
    for code, profile in LANGUAGE_PROFILES.items():
        mapping[profile["label"]] = code
    mapping.update(
        {
            "中文": "mandarin",
            "国语": "mandarin",
            "汉语": "mandarin",
            "华语": "mandarin",
            "英文": "english",
            "英语": "english",
            "广东话": "cantonese",
            "日文": "japanese",
            "日语": "japanese",
            "韩文": "korean",
            "韩语": "korean",
        }
    )
    return mapping


def _find_language_mentions(text: str) -> list[str]:
    mentions: list[str] = []
    for label, code in sorted(_language_mention_map().items(), key=lambda item: -len(item[0])):
        if label in text and code not in mentions:
            mentions.append(code)
    return mentions


def _heuristic_assistant_hints(transcript: str, context: dict[str, Any]) -> dict[str, Any]:
    text = transcript.strip()
    if not text:
        return {"confidence": "low", "intent": None, "actions": {}, "command": None}

    command = _match_voice_command(text)
    if command:
        actions: dict[str, Any] = {}
        intent = "chat"
        if command == "one_way_on":
            actions["one_way"] = True
            intent = "update_settings"
        elif command == "one_way_off":
            actions["one_way"] = False
            intent = "update_settings"
        elif command == "to_assistant":
            actions["mode"] = "assistant"
            intent = "exit_translation"
        elif command == "swap":
            intent = "update_settings"
        return {
            "confidence": "high",
            "intent": intent,
            "actions": actions,
            "command": command,
        }

    actions: dict[str, Any] = {}
    intent: str | None = None
    confidence = "low"

    if any(token in text for token in ("单向传译", "单向模式", "开启单向", "只播放")):
        actions["one_way"] = True
        intent = "update_settings"
        confidence = "medium"
    elif any(token in text for token in ("双向传译", "双向模式", "关闭单向")):
        actions["one_way"] = False
        intent = "update_settings"
        confidence = "medium"

    if any(token in text for token in ("翻译", "互译", "传译")):
        intent = "enter_translation"
        confidence = "medium" if confidence == "low" else confidence

    if any(token in text for token in ("回到助手", "退出翻译", "助手模式", "找助手")):
        intent = "exit_translation"
        actions["mode"] = "assistant"
        confidence = "high"

    mentions = _find_language_mentions(text)
    pair_match = re.search(
        r"(.+?)(?:和|与|跟|到|⇄|↔|转)(.+?)(?:互译|翻译|传译|$)",
        text,
    )
    if pair_match:
        left_mentions = _find_language_mentions(pair_match.group(1))
        right_mentions = _find_language_mentions(pair_match.group(2))
        if left_mentions and right_mentions:
            actions["source_language"] = left_mentions[0]
            actions["target_language"] = right_mentions[0]
            actions["mode"] = "translating"
            intent = "enter_translation"
            confidence = "high"
    elif len(mentions) >= 2 and intent == "enter_translation":
        actions["source_language"] = mentions[0]
        actions["target_language"] = mentions[1]
        actions["mode"] = "translating"
        confidence = "high"
    elif len(mentions) == 1 and intent == "enter_translation":
        current_source = str(context.get("source_language") or "mandarin")
        current_target = str(context.get("target_language") or "english")
        if mentions[0] != current_source:
            actions["target_language"] = mentions[0]
        elif mentions[0] != current_target:
            actions["source_language"] = mentions[0]
        confidence = "medium"

    return {
        "confidence": confidence,
        "intent": intent,
        "actions": actions,
        "command": None,
    }


def _transcripts_compatible(left: str, right: str) -> bool:
    a = left.strip()
    b = right.strip()
    if not a or not b:
        return False
    if a == b or a in b or b in a:
        return True
    overlap = min(len(a), len(b))
    if overlap < 4:
        return False
    shared = sum(1 for char in a if char in b)
    return shared / max(len(a), len(b)) >= 0.72


def _preview_assistant(content: bytes, context: dict[str, Any]) -> dict[str, Any]:
    transcript = _recognize_assistant(content, context)
    command = _match_voice_command(transcript)
    hints = _heuristic_assistant_hints(transcript, context)
    if command:
        hints["command"] = command
        hints["confidence"] = "high"
    return {
        "transcript": transcript,
        "command": command,
        "hints": hints,
    }


def _assistant_plan(
    transcript: str,
    context: dict[str, Any],
    history: list[dict[str, str]],
) -> dict[str, Any]:
    language_codes = ", ".join(LANGUAGE_PROFILES.keys())
    system_prompt = (
        "你是「声桥 Translate」Demo 的语音 AI 助手。"
        "用户通过语音与你沟通，你需要理解意图，并给出简短口语化中文回复。"
        "必须只输出一个 JSON 对象，不要 Markdown，格式："
        '{"intent":"chat|enter_translation|exit_translation|update_settings|pause|resume",'
        '"reply":"给用户的中文回复","actions":{"mode":null,"source_language":null,'
        '"target_language":null,"one_way":null,"voice_language":null}}。'
        f"可用语言代码：{language_codes}。"
        "intent 说明："
        "enter_translation=用户想开始或进入实时翻译；"
        "exit_translation=用户想退出翻译回到助手；"
        "update_settings=只修改语言或单向模式；"
        "pause/resume=暂停或恢复聆听；"
        "chat=闲聊、介绍功能、回答如何使用。"
        "actions 里仅填写需要改变的字段，未改变填 null。"
        "当用户明确要翻译或互译时，优先 enter_translation 并填好语言。"
    )
    context_summary = json.dumps(context, ensure_ascii=False)
    messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
    for item in history[-6:]:
        role = item.get("role")
        content = item.get("content")
        if role in {"user", "assistant"} and isinstance(content, str) and content.strip():
            messages.append({"role": role, "content": content.strip()})
    messages.append(
        {
            "role": "user",
            "content": f"当前状态：{context_summary}\n用户刚才说：{transcript}",
        }
    )
    payload = _post_json(
        "/compatible-mode/v1/chat/completions",
        {
            "model": TRANSLATION_MODEL,
            "messages": messages,
            "temperature": 0.2,
            "max_tokens": 512,
            "enable_thinking": False,
            "stream": False,
            "response_format": {"type": "json_object"},
        },
        "助手理解",
    )
    raw_text = _message_text(_first_message(payload, "助手理解"))
    try:
        parsed = _parse_json_object(raw_text)
    except (ValueError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=502, detail="助手返回了无效指令。") from exc

    intent = str(parsed.get("intent") or "chat").strip()
    if intent not in ASSISTANT_INTENTS:
        intent = "chat"
    reply = str(parsed.get("reply") or "好的，请继续。").strip()
    if not reply:
        reply = "好的，请继续。"
    actions = _normalize_assistant_actions(parsed.get("actions"))
    return {"intent": intent, "reply": reply, "actions": actions}


def _process_utterance(content: bytes, allowed: tuple[str, str]) -> dict[str, str]:
    transcript, spoken = _recognize(content, allowed)
    translation_target = _other_language(spoken, allowed)
    translated = _translate_text(transcript, spoken, translation_target)
    return {
        "transcript": transcript,
        "spoken": spoken,
        "translation_target": translation_target,
        "translated": translated,
    }


def _queue_wechat_notification(
    transcript: str,
    translated: str,
    spoken: str,
    target: str,
) -> str:
    """Synchronously deliver WeCom notification and return the delivery status."""
    try:
        return _send_wechat_notification(transcript, translated, spoken, target)
    except HTTPException as exc:
        detail = exc.detail if isinstance(exc.detail, str) else str(exc.detail)
        logger.warning("企业微信通知失败：%s", detail)
        return "failed"
    except Exception as exc:
        logger.warning("企业微信通知失败：%s", exc)
        return "failed"


def _recognize(audio_content: bytes, allowed: tuple[str, str]) -> tuple[str, str]:
    encoded_audio = base64.b64encode(audio_content).decode("ascii")
    asr_options: dict[str, Any] = {"enable_itn": True}
    payload = _post_json(
        "/compatible-mode/v1/chat/completions",
        {
            "model": ASR_MODEL,
            "messages": [
                {
                    "role": "user",
                    "content": [
                        {
                            "type": "input_audio",
                            "input_audio": {
                                "data": f"data:audio/wav;base64,{encoded_audio}"
                            },
                        }
                    ],
                }
            ],
            "stream": False,
            "asr_options": asr_options,
        },
        "语音识别",
    )

    message = _first_message(payload, "语音识别")
    transcript = _message_text(message)
    if not transcript:
        raise HTTPException(status_code=422, detail="没有检测到清晰语音，请靠近麦克风重试。")

    detected = ""
    annotations = message.get("annotations", [])
    if isinstance(annotations, list):
        for annotation in annotations:
            if isinstance(annotation, dict) and annotation.get("type") == "audio_info":
                detected = str(annotation.get("language", "")).lower()
                break

    spoken = _resolve_spoken_language(detected, transcript, allowed)
    return transcript, spoken


def _translate_text(text: str, source: str, target: str) -> str:
    source_profile = LANGUAGE_PROFILES[source]
    target_profile = LANGUAGE_PROFILES[target]
    instruction = (
        f"将以下{source_profile['label']}口语文本译为"
        f"{target_profile['label']}（{target_profile['style']}）。"
    )

    payload = _post_json(
        "/compatible-mode/v1/chat/completions",
        {
            "model": TRANSLATION_MODEL,
            "messages": [
                {
                    "role": "system",
                    "content": (
                        f"{instruction}保留原意、语气、专名和数字。"
                        "只输出译文，不要解释。"
                    ),
                },
                {"role": "user", "content": text},
            ],
            "temperature": 0.1,
            "max_tokens": 256,
            "enable_thinking": False,
            "stream": False,
        },
        "翻译",
    )

    translated = _message_text(_first_message(payload, "翻译"))
    if not translated:
        raise HTTPException(status_code=502, detail="翻译服务没有返回内容。")
    return translated


def _download_audio(url: str) -> bytes:
    parsed = urlparse(url)
    hostname = (parsed.hostname or "").lower()
    if parsed.scheme not in {"http", "https"} or not hostname.endswith("aliyuncs.com"):
        raise HTTPException(status_code=502, detail="语音合成服务返回了无效音频地址。")
    try:
        # 这是百炼生成的已签名 OSS 地址，不能附带百炼 API 的 Authorization 头。
        response = requests.get(url, timeout=REQUEST_TIMEOUT_SECONDS)
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail=f"获取合成语音失败：{exc}") from exc
    if not response.ok or not response.content:
        raise HTTPException(status_code=502, detail="获取合成语音失败。")
    return response.content


def _synthesize(text: str, target: str) -> bytes:
    voice = LANGUAGE_PROFILES[target]["voice"]
    payload = _post_json(
        "/api/v1/services/audio/tts/SpeechSynthesizer",
        {
            "model": TTS_MODEL,
            "input": {
                "text": text,
                "voice": voice,
                "format": "mp3",
                "sample_rate": 24000,
            },
        },
        "语音合成",
    )

    try:
        audio = payload["output"]["audio"]
    except (KeyError, TypeError) as exc:
        raise HTTPException(status_code=502, detail="语音合成服务没有返回音频。") from exc

    encoded = audio.get("data", "") if isinstance(audio, dict) else ""
    if encoded:
        try:
            return base64.b64decode(encoded, validate=True)
        except (ValueError, TypeError) as exc:
            raise HTTPException(status_code=502, detail="语音合成服务返回了无效音频。") from exc

    url = audio.get("url", "") if isinstance(audio, dict) else ""
    if not url:
        raise HTTPException(status_code=502, detail="语音合成服务没有返回音频。")
    return _download_audio(str(url))


def _parse_bool(value: str | bool, field_name: str) -> bool:
    if isinstance(value, bool):
        return value
    normalized = value.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off", ""}:
        return False
    raise HTTPException(status_code=400, detail=f"{field_name} 必须是布尔值。")


def _wechat_content(transcript: str, translated: str, spoken: str, target: str) -> str:
    spoken_label = LANGUAGE_PROFILES[spoken]["label"]
    target_label = LANGUAGE_PROFILES[target]["label"]
    return (
        "【Lingow 单向传译】\n"
        f"{spoken_label}：{transcript}\n"
        f"{target_label}：{translated}"
    )


def _apply_wechat_settings(settings: dict[str, str]) -> None:
    global WECHAT_WEBHOOK_URL, WECHAT_CORP_ID, WECHAT_AGENT_ID, WECHAT_SECRET, WECHAT_TO_USER, WECHAT_API_BASE
    with _WECHAT_SETTINGS_LOCK:
        WECHAT_WEBHOOK_URL = settings["webhook_url"]
        WECHAT_CORP_ID = settings["corp_id"]
        WECHAT_AGENT_ID = settings["agent_id"]
        WECHAT_SECRET = settings["secret"]
        WECHAT_TO_USER = settings["to_user"]
        WECHAT_API_BASE = settings["api_base"]


def _load_persisted_wechat_settings() -> None:
    if not WECHAT_SETTINGS_PATH.exists():
        return
    try:
        payload = json.loads(WECHAT_SETTINGS_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        logger.warning("读取企业微信本地配置失败：%s", exc)
        return
    if not isinstance(payload, dict):
        return
    current = _get_wechat_settings()
    for key in current:
        value = payload.get(key)
        if isinstance(value, str) and value.strip():
            current[key] = value.strip() if key != "api_base" else value.strip().rstrip("/")
    _apply_wechat_settings(current)


def _persist_wechat_settings(settings: dict[str, str]) -> None:
    try:
        WECHAT_SETTINGS_PATH.write_text(
            json.dumps(settings, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
    except OSError as exc:
        logger.warning("保存企业微信本地配置失败：%s", exc)


def _get_wechat_settings() -> dict[str, str]:
    with _WECHAT_SETTINGS_LOCK:
        return {
            "webhook_url": WECHAT_WEBHOOK_URL,
            "corp_id": WECHAT_CORP_ID,
            "agent_id": WECHAT_AGENT_ID,
            "secret": WECHAT_SECRET,
            "to_user": WECHAT_TO_USER,
            "api_base": WECHAT_API_BASE,
        }


def _wechat_settings_public(settings: dict[str, str] | None = None) -> dict[str, Any]:
    current = settings or _get_wechat_settings()
    webhook_configured = bool(current["webhook_url"])
    app_configured = all(
        current[key] for key in ("corp_id", "agent_id", "secret", "to_user")
    )
    return {
        "webhook_configured": webhook_configured,
        "app_configured": app_configured,
        "delivery_mode": "webhook" if webhook_configured else "app" if app_configured else "none",
        "api_base": current["api_base"],
    }


def _validate_wechat_settings(settings: dict[str, str]) -> None:
    webhook_url = settings["webhook_url"]
    if webhook_url:
        parsed = urlparse(webhook_url)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise HTTPException(status_code=400, detail="企业微信 Webhook 必须是有效的 HTTP(S) 地址。")

    app_values = [settings[key] for key in ("corp_id", "agent_id", "secret", "to_user")]
    if any(app_values) and not all(app_values):
        raise HTTPException(status_code=400, detail="企业微信自建应用的四项配置需要同时填写。")
    if settings["agent_id"]:
        try:
            int(settings["agent_id"])
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="企业微信 AgentId 必须是数字。") from exc

    api_base = urlparse(settings["api_base"])
    if api_base.scheme not in {"http", "https"} or not api_base.netloc:
        raise HTTPException(status_code=400, detail="企业微信 API 地址必须是有效的 HTTP(S) 地址。")


def _wechat_response_error(response: requests.Response, operation: str) -> dict[str, Any]:
    if not response.ok:
        raise HTTPException(status_code=502, detail=f"{operation}失败：HTTP {response.status_code}")
    try:
        payload = response.json()
    except ValueError as exc:
        raise HTTPException(status_code=502, detail=f"{operation}返回了无效数据。") from exc
    if not isinstance(payload, dict) or payload.get("errcode", 0) != 0:
        errmsg = payload.get("errmsg") if isinstance(payload, dict) else "无效响应"
        raise HTTPException(status_code=502, detail=f"{operation}失败：{errmsg or '未知错误'}")
    return payload


def _send_wechat_webhook(content: str, webhook_url: str) -> str:
    try:
        response = requests.post(
            webhook_url,
            json={"msgtype": "text", "text": {"content": content}},
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail=f"企业微信通知失败：{exc}") from exc
    _wechat_response_error(response, "企业微信机器人通知")
    return "sent"


def _send_wechat_app(content: str, settings: dict[str, str]) -> str:
    try:
        token_response = requests.get(
            f"{settings['api_base']}/cgi-bin/gettoken",
            params={"corpid": settings["corp_id"], "corpsecret": settings["secret"]},
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail=f"企业微信鉴权失败：{exc}") from exc
    try:
        token_payload = token_response.json()
    except ValueError as exc:
        raise HTTPException(status_code=502, detail="企业微信鉴权返回了无效数据。") from exc
    if not token_response.ok or not isinstance(token_payload, dict) or token_payload.get("errcode", 0) != 0:
        errmsg = token_payload.get("errmsg") if isinstance(token_payload, dict) else "无效响应"
        raise HTTPException(status_code=502, detail=f"企业微信鉴权失败：{errmsg or '未知错误'}")
    access_token = token_payload.get("access_token")
    if not access_token:
        raise HTTPException(status_code=502, detail="企业微信鉴权没有返回 access_token。")

    try:
        response = requests.post(
            f"{settings['api_base']}/cgi-bin/message/send",
            params={"access_token": access_token},
            json={
                "touser": settings["to_user"],
                "msgtype": "text",
                "agentid": int(settings["agent_id"]),
                "text": {"content": content},
                "safe": 0,
            },
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
    except (ValueError, requests.RequestException) as exc:
        raise HTTPException(status_code=502, detail=f"企业微信应用通知失败：{exc}") from exc
    _wechat_response_error(response, "企业微信应用通知")
    return "sent"


def _send_wechat_notification(
    transcript: str,
    translated: str,
    spoken: str,
    target: str,
) -> str:
    """Send the non-voice direction to a configured WeCom destination."""
    content = _wechat_content(transcript, translated, spoken, target)
    settings = _get_wechat_settings()
    if settings["webhook_url"]:
        return _send_wechat_webhook(content, settings["webhook_url"])
    if all(settings[key] for key in ("corp_id", "agent_id", "secret", "to_user")):
        return _send_wechat_app(content, settings)
    return "not-configured"


@app.get("/")
def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/health")
def health() -> Dict[str, Union[str, bool]]:
    wechat_settings = _get_wechat_settings()
    wechat_public = _wechat_settings_public(wechat_settings)
    return {
        "status": "ok",
        "provider": "Alibaba Cloud Model Studio",
        "api_key_configured": bool(DASHSCOPE_API_KEY),
        "asr_model": ASR_MODEL,
        "translation_model": TRANSLATION_MODEL,
        "tts_model": TTS_MODEL,
        "wechat_webhook_configured": wechat_public["webhook_configured"],
        "wechat_app_configured": wechat_public["app_configured"],
    }


@app.get("/api/settings")
def get_settings() -> dict[str, Any]:
    return {"wechat": _wechat_settings_public()}


@app.put("/api/settings")
def update_settings(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
    if not isinstance(payload, dict):
        raise HTTPException(status_code=400, detail="设置内容必须是 JSON 对象。")

    allowed = {"webhook_url", "corp_id", "agent_id", "secret", "to_user", "api_base"}
    unknown = set(payload) - allowed
    if unknown:
        raise HTTPException(status_code=400, detail=f"不支持的设置字段：{', '.join(sorted(unknown))}")

    current = _get_wechat_settings()
    for key, raw_value in payload.items():
        if raw_value is None:
            continue
        if not isinstance(raw_value, str):
            raise HTTPException(status_code=400, detail=f"{key} 必须是字符串。")
        value = raw_value.strip()
        if key == "webhook_url":
            current[key] = value
        elif value:
            current[key] = value.rstrip("/") if key == "api_base" else value

    _validate_wechat_settings(current)
    _apply_wechat_settings(current)
    _persist_wechat_settings(_get_wechat_settings())
    return {"wechat": _wechat_settings_public(current)}


@app.delete("/api/settings/wechat")
def clear_wechat_settings() -> dict[str, Any]:
    _apply_wechat_settings(
        {
            "webhook_url": "",
            "corp_id": "",
            "agent_id": "",
            "secret": "",
            "to_user": "",
            "api_base": WECHAT_API_BASE,
        }
    )
    if WECHAT_SETTINGS_PATH.exists():
        try:
            WECHAT_SETTINGS_PATH.unlink()
        except OSError as exc:
            logger.warning("删除企业微信本地配置失败：%s", exc)
    return {"wechat": _wechat_settings_public()}


@app.post("/api/translate-utterance")
async def translate_utterance(
    audio: UploadFile = File(...),
    source_language: str = Form("mandarin"),
    target_language: str = Form("cantonese"),
    one_way: str = Form("false"),
    voice_language: str = Form(""),
) -> JSONResponse:
    content = await audio.read()
    if not content:
        raise HTTPException(status_code=400, detail="收到的音频为空。")
    if len(content) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="单段音频过大，请缩短发言。")

    source = _normalize_language(source_language, "source_language")
    target = _normalize_language(target_language, "target_language")
    if source == target:
        raise HTTPException(status_code=400, detail="语言一和语言二不能相同。")

    allowed = (source, target)
    one_way_enabled = _parse_bool(one_way, "one_way")
    voice = target
    if one_way_enabled:
        voice = _normalize_language(voice_language or target, "voice_language")
        if voice not in allowed:
            raise HTTPException(
                status_code=400,
                detail="voice_language 必须是当前会话的语言一或语言二。",
            )

    transcript, spoken = await run_in_threadpool(_recognize, content, allowed)
    command = _match_voice_command(transcript)
    if command:
        return JSONResponse(
            {
                "command": command,
                "transcript": transcript,
                "translated": "",
                "source_language": spoken,
                "target_language": _other_language(spoken, allowed),
                "should_speak": False,
                "wechat_delivery": "skipped",
            }
        )

    translation_target = _other_language(spoken, allowed)
    translated = await run_in_threadpool(
        _translate_text,
        transcript,
        spoken,
        translation_target,
    )
    should_speak = not one_way_enabled or translation_target == voice
    wechat_delivery = "skipped"
    if one_way_enabled and not should_speak:
        wechat_delivery = await run_in_threadpool(
            _queue_wechat_notification,
            transcript,
            translated,
            spoken,
            translation_target,
        )

    return JSONResponse(
        {
            "command": None,
            "transcript": transcript,
            "translated": translated,
            "source_language": spoken,
            "target_language": translation_target,
            "should_speak": should_speak,
            "wechat_delivery": wechat_delivery,
        }
    )


@app.post("/api/assistant/preview")
async def assistant_preview(
    audio: UploadFile = File(...),
    context: str = Form("{}"),
) -> JSONResponse:
    content = await audio.read()
    if not content:
        raise HTTPException(status_code=400, detail="收到的音频为空。")
    if len(content) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="单段音频过大，请缩短发言。")

    try:
        session_context = json.loads(context or "{}")
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="context 必须是 JSON 对象。") from exc
    if not isinstance(session_context, dict):
        raise HTTPException(status_code=400, detail="context 必须是 JSON 对象。")

    preview = await run_in_threadpool(_preview_assistant, content, session_context)
    return JSONResponse(preview)


@app.post("/api/assistant/plan")
async def assistant_plan_endpoint(
    transcript: str = Form(...),
    context: str = Form("{}"),
    history: str = Form("[]"),
) -> JSONResponse:
    normalized = transcript.strip()
    if not normalized:
        raise HTTPException(status_code=400, detail="transcript 不能为空。")

    try:
        session_context = json.loads(context or "{}")
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="context 必须是 JSON 对象。") from exc
    if not isinstance(session_context, dict):
        raise HTTPException(status_code=400, detail="context 必须是 JSON 对象。")

    try:
        session_history = json.loads(history or "[]")
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="history 必须是 JSON 数组。") from exc
    if not isinstance(session_history, list):
        raise HTTPException(status_code=400, detail="history 必须是 JSON 数组。")

    command = _match_voice_command(normalized)
    if command:
        if command == "to_assistant":
            return JSONResponse(
                {
                    "transcript": normalized,
                    "intent": "exit_translation",
                    "reply": "好的，已回到 AI 助手。",
                    "actions": {"mode": "assistant"},
                }
            )
        command_replies = {
            "stop": "好的，已暂停聆听。",
            "start": "好的，继续聆听。",
            "swap": "好的，我来帮你交换语言。",
            "one_way_on": "好的，已开启单向传译。",
            "one_way_off": "好的，已切换为双向传译。",
        }
        return JSONResponse(
            {
                "transcript": normalized,
                "intent": "chat",
                "reply": command_replies.get(command, "好的。"),
                "actions": {},
                "command": command,
            }
        )

    plan = await run_in_threadpool(
        _assistant_plan,
        normalized,
        session_context,
        session_history,
    )
    return JSONResponse({"transcript": normalized, **plan})


@app.post("/api/assistant/chat")
async def assistant_chat(
    audio: UploadFile = File(...),
    context: str = Form("{}"),
    history: str = Form("[]"),
    prefetch_plan: str = Form(""),
) -> JSONResponse:
    content = await audio.read()
    if not content:
        raise HTTPException(status_code=400, detail="收到的音频为空。")
    if len(content) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="单段音频过大，请缩短发言。")

    try:
        session_context = json.loads(context or "{}")
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="context 必须是 JSON 对象。") from exc
    if not isinstance(session_context, dict):
        raise HTTPException(status_code=400, detail="context 必须是 JSON 对象。")

    try:
        session_history = json.loads(history or "[]")
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="history 必须是 JSON 数组。") from exc
    if not isinstance(session_history, list):
        raise HTTPException(status_code=400, detail="history 必须是 JSON 数组。")

    transcript = await run_in_threadpool(_recognize_assistant, content, session_context)

    if prefetch_plan:
        plan_text = prefetch_plan if isinstance(prefetch_plan, str) else ""
        if plan_text.strip():
            try:
                cached = json.loads(plan_text)
            except json.JSONDecodeError:
                cached = None
            if isinstance(cached, dict):
                cached_transcript = str(cached.get("transcript") or "").strip()
                cached_payload = cached.get("plan")
                if (
                    cached_transcript
                    and isinstance(cached_payload, dict)
                    and _transcripts_compatible(cached_transcript, transcript)
                ):
                    return JSONResponse({"transcript": transcript, **cached_payload})

    command = _match_voice_command(transcript)
    if command:
        if command == "to_assistant":
            return JSONResponse(
                {
                    "transcript": transcript,
                    "intent": "exit_translation",
                    "reply": "好的，已回到 AI 助手。",
                    "actions": {"mode": "assistant"},
                }
            )
        command_replies = {
            "stop": "好的，已暂停聆听。",
            "start": "好的，继续聆听。",
            "swap": "好的，我来帮你交换语言。",
            "one_way_on": "好的，已开启单向传译。",
            "one_way_off": "好的，已切换为双向传译。",
        }
        return JSONResponse(
            {
                "transcript": transcript,
                "intent": "chat",
                "reply": command_replies.get(command, "好的。"),
                "actions": {},
                "command": command,
            }
        )

    plan = await run_in_threadpool(
        _assistant_plan,
        transcript,
        session_context,
        session_history,
    )
    return JSONResponse({"transcript": transcript, **plan})


@app.post("/api/synthesize-speech")
async def synthesize_speech(
    text: str = Form(...),
    target_language: str = Form(...),
) -> Response:
    normalized_text = text.strip()
    if not normalized_text:
        raise HTTPException(status_code=400, detail="合成文本不能为空。")

    target = _normalize_language(target_language, "target_language")
    mp3 = await run_in_threadpool(_synthesize, normalized_text, target)
    return Response(
        content=mp3,
        media_type="audio/mpeg",
        headers={"Cache-Control": "no-store"},
    )


@app.post("/api/translate-audio")
async def translate_audio(
    audio: UploadFile = File(...),
    source_language: str = Form("mandarin"),
    target_language: str = Form("cantonese"),
    one_way: str = Form("false"),
    voice_language: str = Form(""),
) -> Response:
    content = await audio.read()
    if not content:
        raise HTTPException(status_code=400, detail="收到的音频为空。")
    if len(content) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail="单段音频过大，请缩短发言。")

    source = _normalize_language(source_language, "source_language")
    target = _normalize_language(target_language, "target_language")
    if source == target:
        raise HTTPException(status_code=400, detail="语言一和语言二不能相同。")

    allowed = (source, target)
    one_way_enabled = _parse_bool(one_way, "one_way")
    voice = target
    if one_way_enabled:
        voice = _normalize_language(voice_language or target, "voice_language")
        if voice not in allowed:
            raise HTTPException(
                status_code=400,
                detail="voice_language 必须是当前会话的语言一或语言二。",
            )

    result = await run_in_threadpool(_process_utterance, content, allowed)
    transcript = result["transcript"]
    spoken = result["spoken"]
    translation_target = result["translation_target"]
    translated = result["translated"]
    should_speak = not one_way_enabled or translation_target == voice
    wechat_delivery = "skipped"
    if one_way_enabled and not should_speak:
        wechat_delivery = await run_in_threadpool(
            _queue_wechat_notification,
            transcript,
            translated,
            spoken,
            translation_target,
        )
        mp3 = b""
    else:
        mp3 = await run_in_threadpool(_synthesize, translated, translation_target)

    transcript_header = base64.b64encode(transcript.encode("utf-8")).decode("ascii")
    translation_header = base64.b64encode(translated.encode("utf-8")).decode("ascii")

    return Response(
        content=mp3,
        media_type="audio/mpeg",
        headers={
            "X-Source-Language": spoken,
            "X-Target-Language": translation_target,
            "X-Transcript-Base64": transcript_header,
            "X-Translation-Base64": translation_header,
            "X-Audio-Suppressed": str(not should_speak).lower(),
            "X-WeChat-Delivery": wechat_delivery,
            "Cache-Control": "no-store",
        },
    )


_load_persisted_wechat_settings()
