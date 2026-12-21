"""テストの共通の準備。

OpenAI API は一切呼ばない(料金0円)。そのために2重に守っている。
  1. からうちモード(DRY_RUN=true)にする
  2. それでも API を呼ぼうとしたら、テストを失敗させる(get_client を差しかえる)

※ app.main を読みこむと、.env の内容で環境変数が上書きされる(load_dotenv(override=True))。
  .env は DRY_RUN=false なので、DRY_RUN は app.main を読みこんだ「あと」に設定する。
"""

import pytest

import app.main  # noqa: F401  先に読みこむ(.env で上書きされるのを、ここで済ませておく)
from app import config, generator, openai_client, recognizer, session, winprint


def _no_api(*args, **kwargs):
    raise AssertionError("テストで OpenAI API を呼ぼうとしました(料金がかかるので止めました)")


def _no_printer(*args, **kwargs):
    raise AssertionError("テストで 本物のプリンターへ 送ろうとしました")


@pytest.fixture(autouse=True)
def safe_env(monkeypatch, tmp_path):
    from app import print_session
    monkeypatch.setattr(print_session, "PREFERENCE", tmp_path / "printer.txt")
    monkeypatch.setattr(print_session, "session", print_session.PrintSession())
    monkeypatch.setenv("DRY_RUN", "true")
    monkeypatch.setenv("MONJAN_SYNC", "off")
    from app import operations
    monkeypatch.setattr(operations, "DB", tmp_path / "operations" / "records.sqlite3")
    monkeypatch.setenv("TEXT_MODEL", "test-text-model")
    monkeypatch.setenv("IMAGE_MODEL", "test-image-model")
    # .env の値によらず、決まった設定で試す(詳しいプロンプトを試すテストは、その中で変える)
    monkeypatch.setenv("IMAGE_PROMPT_STYLE", "simple")
    monkeypatch.setenv("IMAGE_PARTIAL_IMAGES", "2")
    monkeypatch.delenv("KEEP_SOURCE_PHOTOS", raising=False)
    monkeypatch.delenv("KEEP_CANDIDATES", raising=False)
    # カードを 本当に刷らない(.env が printer でも。印刷を試すテストは その中で変える)
    monkeypatch.setenv("PRINT_MODE", "off")
    # カードを 本当に 公開しない(公開を試すテストは その中で変える。上げる処理は 差しかえる)
    monkeypatch.setenv("PUBLISH_MODE", "off")
    # ほかの PC の ずかんと まとめる .env でも、テストは 印なし・並べる ずかん なしで(試すテストは その中で変える)
    monkeypatch.setenv("PUBLISH_TAG", "")
    monkeypatch.setenv("PUBLISH_ALSO", "")
    # 2台の PC を つなぐ .env でも、テストは 1台で 数え、1台目へ 頼まない・届けない(試すテストは その中で変える)
    monkeypatch.setenv("PC_LINK", "off")
    monkeypatch.setenv("MAIN_PC_URL", "")
    monkeypatch.setenv("PC_LINK_KEY", "")
    monkeypatch.setenv("PRINT_ENGINE", "gdi")
    monkeypatch.setenv("PRINTER_NAME", "")
    monkeypatch.setenv("PRINT_OFFSET_X_MM", "")
    monkeypatch.setenv("PRINT_OFFSET_Y_MM", "")
    # 本物のプリンターへ 送らない・問い合わせない(winprint を試すテストは 中の部品を 差しかえる)
    monkeypatch.setattr(winprint, "print_pdf", _no_printer)
    monkeypatch.setattr(winprint, "setup_info", lambda printer="": {"ok": False, "error": "テストでは プリンターを使いません", "sides": {}})
    for module in (openai_client, recognizer, generator):
        if hasattr(module, "get_client"):
            monkeypatch.setattr(module, "get_client", _no_api)
    assert openai_client.is_dry_run()

    # 写真と結果は、テストごとの一時フォルダに保存する(uploads/・outputs/ を汚さない)
    uploads = tmp_path / "uploads"
    outputs = tmp_path / "outputs"
    uploads.mkdir()
    outputs.mkdir()
    monkeypatch.setattr(config, "UPLOADS_DIR", uploads)
    monkeypatch.setattr(config, "OUTPUTS_DIR", outputs)

    # 名前の候補の記録は、テストごとに空にする
    for store in (session.name_choices, session.chosen_names, session.photo_outputs):
        store.clear()
    yield


@pytest.fixture
def confirmed_printer(monkeypatch, safe_env):
    """既存の印刷テストは会場でF2の開始を済ませた状態を模擬する。"""
    from app import print_session
    gate = print_session.PrintSession()
    monkeypatch.setattr(print_session, "session", gate)
    monkeypatch.setattr(print_session, "destination", lambda: "テスト機")
    monkeypatch.setattr(winprint, "spool_state", lambda name: (0, 0, 0))
    with monkeypatch.context() as mp:
        mp.setenv("PRINT_MODE", "printer")
        gate.start("テスト機", 0)
