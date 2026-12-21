"""展示前チェック。画像生成・印刷・接続コードの発行はしない。"""
import json
import re
import shutil
import socket
import ssl

from PIL import Image
from openai import APIStatusError

from . import config, openai_client, operations, print_session, winprint
from .env import env_str


def network():
    try:
        host = "api.openai.com"
        with socket.create_connection((host, 443), timeout=4) as sock:
            with ssl.create_default_context().wrap_socket(sock, server_hostname=host):
                return "ok", "OpenAI のサーバーに接続できました。"
    except OSError:
        return "error", "OpenAI に接続できません。Wi-Fi とネット接続を確認してください。"


def image_api():
    if openai_client.is_dry_run():
        return "warn", "テストモードです。本番は DRY_RUN=false にして再起動してください。"
    for key in ("OPENAI_API_KEY", "IMAGE_MODEL", "TEXT_MODEL"):
        if not env_str(key):
            return "error", f".env の {key} を設定して再起動してください。"
    try:
        client = openai_client.get_client(timeout=5)
        client.models.retrieve(env_str("IMAGE_MODEL"))
    except APIStatusError as exc:
        if exc.status_code == 401:
            return "error", "認証できません。.env の API キーを確認してください。"
        if exc.status_code in (403, 404):
            return "warn", "モデル情報を取得できません。IMAGE_MODEL とキーの閲覧権限を確認してください。"
        if exc.status_code == 429:
            return "warn", "API の利用制限です。利用状況を確認してください。"
        return "error", "API の応答エラーです。時間を置いて再チェックしてください。"
    return "ok", "認証と画像モデルの照会に成功しました。生成と残高は未確認です。"


def printer():
    mode = print_session.configured()
    if mode != "printer":
        label = "PDF 保存" if mode == "pdf" else "印刷なし"
        return "warn", f"{label}の設定です。実機を使う場合は PRINT_MODE=printer にして再起動してください。"
    try:
        name = print_session.destination()
        if not name:
            return "error", "Windows の既定のプリンターを確認してください。"
        winprint.check_ready(name, require_empty=True)
    except RuntimeError as exc:
        return "error", str(exc)
    target = print_session.session.snapshot()[1]
    if not target:
        return "warn", f"{name} のキューは空です。接続と用紙を確認し「実機印刷」で開始してください。"
    if target != name:
        return "error", "出力先が変わりました。「実機印刷」で停止して、再度開始してください。"
    return "ok", f"{name} は印刷許可済みです。Windows 上のエラー・印刷待ちはありません。"


def dashboard():
    if not operations.enabled():
        return "warn", "運営機能がオフです。モンじゃん！.exe から起動してください。"
    if operations.fault or not operations.DB.is_file():
        return "error", "運営記録に異常があります。空き容量を確認し、再起動してください。"
    with operations.database() as db:
        for table in ("plays", "prints", "changes"):
            db.execute(f"SELECT 1 FROM {table} LIMIT 1")
    if not all((config.STATIC_DIR / "ops" / f).is_file() for f in ("index.html", "app.js", "style.css")):
        return "error", "運営画面のファイルが不足しています。ゲームを更新してください。"
    if config.phone_url().startswith("http://127.0.0.1:"):
        return "warn", "記録は利用できます。別端末を使う場合は Wi-Fi を確認してください。"
    return "ok", "運営画面のファイルと記録を確認しました。接続台数は「運営端末の接続」で確認できます。"


def storage():
    free = shutil.disk_usage(config.OUTPUTS_DIR).free
    detail = f"保存先の空き容量は {free / 2**30:.2f} GiB です。"
    if free < 2**30:
        return "warn", detail + " 展示前に 1 GiB 以上を目安に空けてください。"
    return "ok", detail


def game():
    root = config.BATTLE_DIR.resolve()

    def asset(path):
        file = (root / path.lstrip("/")).resolve()
        if not file.is_relative_to(root) or not file.is_file() or not file.stat().st_size:
            raise ValueError
        return file

    def read(path):
        return json.loads(asset(path).read_text(encoding="utf-8"))

    try:
        index = asset("index.html").read_text(encoding="utf-8")
        for ext in ("js", "css"):
            asset(re.search(r'"/battle/(assets/index-[\w-]+\.' + ext + r')"', index)[1])
        if not read("data/battle-config.json")["rounds"]:
            raise ValueError
        paths = set()
        for file, key in (("game-config", "monsters"), ("round1", "opponents"), ("bosses", "bosses")):
            entries = read(f"data/{file}.json")[key]
            if not isinstance(entries, list) or not entries:
                raise ValueError
            paths.update(entries)
        for path in paths:
            monster = read(path)
            if not monster["id"] or not monster["name"]:
                raise ValueError
            with Image.open(asset(monster["image"])) as image:
                image.verify()
    except (OSError, ValueError, TypeError, KeyError, AttributeError, SyntaxError):
        return "error", "ゲームのデータか画像を読み込めません。battle で npm.cmd run build を実行してください。"
    return "ok", f"ゲーム本体とモンスター {len(paths)} 体のデータ・画像を確認しました。"


CHECKS = {"network": network, "image": image_api, "printer": printer,
          "operations": dashboard, "storage": storage, "game": game}
