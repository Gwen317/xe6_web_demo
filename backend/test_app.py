import asyncio
import io
import json
import unittest
from unittest.mock import patch

from fastapi import UploadFile
from fastapi import HTTPException

import app


class FakeProviderResponse:
    ok = True
    status_code = 200

    def __init__(self, payload):
        self.payload = payload

    def json(self):
        return self.payload


class OneWayTranslationTests(unittest.TestCase):
    def upload(self):
        return UploadFile(file=io.BytesIO(b"wav data"), filename="utterance.wav")

    def test_non_voice_direction_sends_wechat_without_synthesizing(self):
        sent = []
        synthesized = []

        with (
            patch.object(app, "_recognize", return_value=("Hello", "english")),
            patch.object(app, "_translate_text", return_value="你好"),
            patch.object(app, "_send_wechat_notification", side_effect=lambda *args: sent.append(args) or "sent"),
            patch.object(app, "_synthesize", side_effect=lambda *args: synthesized.append(args)),
        ):
            response = asyncio.run(
                app.translate_audio(
                    audio=self.upload(),
                    source_language="mandarin",
                    target_language="english",
                    one_way="true",
                    voice_language="english",
                )
            )

        self.assertEqual(response.body, b"")
        self.assertEqual(response.headers["X-Audio-Suppressed"], "true")
        self.assertEqual(response.headers["X-WeChat-Delivery"], "sent")
        self.assertEqual(len(sent), 1)
        self.assertEqual(synthesized, [])

    def test_voice_direction_still_synthesizes(self):
        synthesized = []

        with (
            patch.object(app, "_recognize", return_value=("你好", "mandarin")),
            patch.object(app, "_translate_text", return_value="Hello"),
            patch.object(app, "_synthesize", side_effect=lambda *args: synthesized.append(args) or b"mp3"),
        ):
            response = asyncio.run(
                app.translate_audio(
                    audio=self.upload(),
                    source_language="mandarin",
                    target_language="english",
                    one_way="true",
                    voice_language="english",
                )
            )

        self.assertEqual(response.body, b"mp3")
        self.assertEqual(response.headers["X-Audio-Suppressed"], "false")
        self.assertEqual(response.headers["X-WeChat-Delivery"], "skipped")
        self.assertEqual(synthesized, [("Hello", "english")])

    def test_voice_language_must_be_in_session_pair(self):
        with self.assertRaises(HTTPException) as raised:
            asyncio.run(
                app.translate_audio(
                    audio=self.upload(),
                    source_language="mandarin",
                    target_language="english",
                    one_way="true",
                    voice_language="japanese",
                )
            )
        self.assertEqual(raised.exception.status_code, 400)


class SettingsTests(unittest.TestCase):
    def setUp(self):
        self.original = app._get_wechat_settings()

    def tearDown(self):
        with app._WECHAT_SETTINGS_LOCK:
            app.WECHAT_WEBHOOK_URL = self.original["webhook_url"]
            app.WECHAT_CORP_ID = self.original["corp_id"]
            app.WECHAT_AGENT_ID = self.original["agent_id"]
            app.WECHAT_SECRET = self.original["secret"]
            app.WECHAT_TO_USER = self.original["to_user"]
            app.WECHAT_API_BASE = self.original["api_base"]

    def test_save_returns_only_non_secret_status(self):
        result = app.update_settings({"webhook_url": "https://example.test/wecom"})
        self.assertEqual(result["wechat"]["delivery_mode"], "webhook")
        self.assertNotIn("webhook_url", result["wechat"])
        self.assertNotIn("secret", result["wechat"])
        self.assertTrue(app.get_settings()["wechat"]["webhook_configured"])

    def test_invalid_webhook_is_rejected(self):
        with self.assertRaises(HTTPException) as raised:
            app.update_settings({"webhook_url": "not-a-url"})
        self.assertEqual(raised.exception.status_code, 400)

    def test_partial_app_configuration_is_rejected(self):
        with self.assertRaises(HTTPException) as raised:
            app.update_settings({"corp_id": "corp", "agent_id": "100"})
        self.assertEqual(raised.exception.status_code, 400)


class VoiceCommandTests(unittest.TestCase):
    def test_match_voice_command(self):
        self.assertEqual(app._match_voice_command("结束对话"), "stop")
        self.assertEqual(app._match_voice_command("开始"), "start")
        self.assertEqual(app._match_voice_command("交换语言"), "swap")
        self.assertEqual(app._match_voice_command("回到助手"), "to_assistant")
        self.assertIsNone(app._match_voice_command("你好，我想办业务"))


class AssistantTests(unittest.TestCase):
    def upload(self):
        return UploadFile(file=io.BytesIO(b"wav data"), filename="utterance.wav")

    def test_assistant_voice_command_returns_command_field(self):
        with patch.object(app, "_recognize_assistant", return_value="停止"):
            response = asyncio.run(
                app.assistant_chat(
                    audio=self.upload(),
                    context='{"mode":"assistant","source_language":"mandarin","target_language":"english"}',
                    history="[]",
                    prefetch_plan="",
                )
            )
        data = json.loads(response.body)
        self.assertEqual(data["command"], "stop")
        self.assertIn("暂停", data["reply"])

    def test_assistant_plan_parses_json(self):
        payload = {
            "choices": [{"message": {"content": '{"intent":"enter_translation","reply":"好的，开始互译。","actions":{"mode":"translating","source_language":"mandarin","target_language":"english","one_way":null,"voice_language":null}}'}}]
        }
        with patch.object(app, "_post_json", return_value=payload):
            plan = app._assistant_plan(
                "开始普通话和英语互译",
                {"mode": "assistant", "source_language": "mandarin", "target_language": "cantonese"},
                [],
            )
        self.assertEqual(plan["intent"], "enter_translation")
        self.assertEqual(plan["actions"]["source_language"], "mandarin")
        self.assertEqual(plan["actions"]["target_language"], "english")

    def test_heuristic_hints_detect_translation_pair(self):
        hints = app._heuristic_assistant_hints(
            "开始普通话和英语互译",
            {"source_language": "mandarin", "target_language": "cantonese"},
        )
        self.assertEqual(hints["intent"], "enter_translation")
        self.assertEqual(hints["confidence"], "high")
        self.assertEqual(hints["actions"]["source_language"], "mandarin")
        self.assertEqual(hints["actions"]["target_language"], "english")

    def test_heuristic_hints_detect_one_way(self):
        hints = app._heuristic_assistant_hints("单向传译", {})
        self.assertEqual(hints["actions"]["one_way"], True)
        self.assertEqual(hints["confidence"], "high")

    def test_transcripts_compatible(self):
        self.assertTrue(app._transcripts_compatible("开始普通话和英语互译", "普通话和英语互译"))
        self.assertFalse(app._transcripts_compatible("你好", "开始翻译"))

    def test_assistant_preview_endpoint(self):
        with patch.object(
            app,
            "_preview_assistant",
            return_value={
                "transcript": "开启单向传译",
                "command": "one_way_on",
                "hints": {"confidence": "high", "intent": "update_settings", "actions": {"one_way": True}, "command": "one_way_on"},
            },
        ):
            response = asyncio.run(
                app.assistant_preview(
                    audio=self.upload(),
                    context='{"mode":"assistant"}',
                )
            )
        data = json.loads(response.body)
        self.assertEqual(data["command"], "one_way_on")
        self.assertTrue(data["hints"]["actions"]["one_way"])


if __name__ == "__main__":
    unittest.main()
