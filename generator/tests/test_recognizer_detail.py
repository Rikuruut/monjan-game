from unittest.mock import Mock

from app import recognizer


def test_only_photo_recognition_uses_high_detail(monkeypatch):
    client = Mock()
    client.responses.parse.return_value = Mock(output_parsed=None, usage=None)
    monkeypatch.setattr(recognizer, "get_client", lambda: client)
    monkeypatch.setenv("DRY_RUN", "false")

    recognizer.quick_check(b"photo")
    recognizer.recognize(b"photo", "ライオン")
    plan = recognizer.choose_plan("ライオン", simple=True)
    recognizer.describe(b"photo", "ライオン", "いちご", plan)

    images = [
        item
        for call in client.responses.parse.call_args_list
        for item in call.kwargs["input"][0]["content"]
        if item["type"] == "input_image"
    ]
    assert [image.get("detail", "auto") for image in images] == ["high", "high", "auto"]
