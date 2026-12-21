"""Windows 用クラウド同期設定。接続確認では端末認証以外のデータを送らない。"""
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import urllib.error

from . import cloud_sync, config
from .env import env_flag

FLAG = re.compile(rb"(?m)^[ \t]*(?:export[ \t]+)?MONJAN_SYNC[ \t]*=[^\r\n]*")


def set_flag(raw, enabled):
    """ほかの設定・コメント行・改行コードをそのまま保つ。"""
    raw.decode("utf-8")
    if raw.startswith(b"\xef\xbb\xbfMONJAN_SYNC="):
        raw = raw[3:]
    setting = b"MONJAN_SYNC=" + (b"true" if enabled else b"false")
    if FLAG.search(raw):
        return FLAG.sub(setting, raw)
    newline = b"\r\n" if b"\r\n" in raw else b"\n"
    return raw + (b"" if not raw or raw.endswith(b"\n") else newline) + setting + newline


def write_atomic(path, data):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        temp = Path(f.name)
    try:
        temp.write_bytes(data)
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def save(root, settings, enabled):
    env = root / ".env"
    target = root / "operations" / "sync-profile.json"
    old_env = env.read_bytes()
    new_env = set_flag(old_env, enabled)
    if settings is None:
        if enabled:
            raise ValueError("認証ファイルがありません。")
        write_atomic(env, new_env)
        return
    target.parent.mkdir(exist_ok=True)
    old = target.read_bytes() if target.exists() else None
    if old is not None and cloud_sync.read_profile(target)["device"] != settings["device"]:
        raise ValueError("登録済みのPCと端末が違います。元のPC用の認証ファイルを選んでください。")
    # 設定の途中で失敗した場合は元の端末設定に戻す。
    write_atomic(target, json.dumps(settings, indent=2).encode())
    try:
        if env.read_bytes() != old_env:
            raise ValueError("設定ファイルが変更されました。もう一度実行してください。")
        if old_env != new_env:
            write_atomic(env, new_env)
    except Exception:
        if old is None:
            target.unlink(missing_ok=True)
        else:
            write_atomic(target, old)
        raise


def check(path):
    try:
        settings = cloud_sync.read_profile(path)
    except (ValueError, OSError):
        raise ValueError("認証ファイルを読み込めません。正しいJSONファイルを選んでください。") from None
    for letter in ("A", "B"):
        if path.name.lower().startswith("monjan-" + letter.lower()) and settings["device"] != letter:
            raise ValueError("ファイル名と端末が一致しません。")
    result = cloud_sync.Remote(settings).request("status")
    if result.get("device") != settings["device"] or result.get("ready") is not True:
        raise ValueError("端末の認証またはクラウドの準備が完了していません。")
    return settings


def choose():
    try:
        import tkinter as tk
        from tkinter import filedialog
        with_root = tk.Tk()
    except (ImportError, RuntimeError):
        return input("認証ファイルをこの窓にドラッグし、Enter を押してください。\n").strip().strip('"')
    except tk.TclError:
        return input("認証ファイルのパスを入力してください。\n").strip().strip('"')
    with_root.withdraw()
    try:
        folder = Path(os.environ["LOCALAPPDATA"]) / "Monjan/SyncSetup"
        return filedialog.askopenfilename(parent=with_root, title="このPC専用の monjan-A.json または monjan-B.json を選択",
                                          initialdir=str(folder if folder.is_dir() else Path.home() / "Downloads"),
                                          filetypes=[("端末の認証ファイル", "*.json")])
    finally:
        with_root.destroy()


def main():
    root = config.BASE_DIR
    target = root / "operations" / "sync-profile.json"
    if not (root / ".env").is_file():
        raise ValueError("generator の .env がありません。先にゲームの初期設定を行ってください。")
    print("\nモンじゃん！　クラウド同期設定\nゲームを終了した状態で設定してください。")
    print("現在の設定　" + ("同期オン" if env_flag("MONJAN_SYNC") else "同期オフ"))
    print("  1　認証ファイルを選んで接続テスト・初期設定")
    if target.exists():
        print("  2　登録済みの認証ファイルで接続テスト・再設定")
    print("  3　同期を停止（通信不要）\n  0　何も変更せず終了")
    cmd = input("番号を入力して Enter　").strip()
    if cmd == "3":
        save(root, None, False)
        print("同期をオフにしました。クラウドの記録は削除されません。")
        return
    if cmd == "1":
        selected = choose()
        if not selected:
            return
        target = Path(selected)
    elif cmd != "2" or not target.is_file():
        print("設定は変更していません。")
        return
    print("接続テスト中…　作品・履歴は送信しません。")
    settings = check(target)
    device = settings["device"]
    print(f"\n接続成功　PC {device}　（A は自分用、B は友人用）")
    print("同じ認証ファイルを2台で使わないでください。")
    if device == "B":
        print("登録後は古い図鑑URLと個別の自動公開を使いません。共通図鑑の更新はPC Aが担当します。")
    print("  1　登録のみ（同期オフ）\n  2　登録して次回のゲーム起動から同期\n  0　設定を変更せず終了")
    mode = input("番号を入力して Enter　").strip()
    if mode not in ("1", "2"):
        return
    if mode == "2":
        print("「一般公開」のカード表は共通図鑑に掲載されます。公開を取り消したら再度同期してください。")
        print("「友人のみ」「友人＋会場」「一般公開」「既存Web＋友人」の作品と、過去を含むプレイ履歴・印刷履歴・推定料金を共有します。")
        print("それ以外は絵と作品情報を送らず、履歴の作品名と番号も伏せます。")
        print("同期を停止しても送信済みのデータは残ります。")
        if input(f"共有を開始する場合のみ、このPCの記号 {device} を入力して Enter　").strip().upper() != device:
            print("設定は変更していません。")
            return
    save(root, settings, mode == "2")
    if mode == "2":
        print("同期をオンにしました。次回起動後、F2 → データ管理で最終同期時刻を確認してください。")
    else:
        print("認証ファイルを登録しました。同期はオフです。")


if __name__ == "__main__":
    try:
        main()
    except urllib.error.HTTPError as exc:
        print("認証ファイルが無効です。" if exc.code == 401 else "同期サーバーを確認してください。")
        sys.exit(1)
    except urllib.error.URLError:
        print("接続できません。ネット接続とPCの日時を確認してください。")
        sys.exit(1)
    except (ValueError, UnicodeError) as exc:
        print(str(exc) if type(exc) is ValueError else "設定ファイルの形式を確認してください。")
        sys.exit(1)
    except (EOFError, KeyboardInterrupt):
        print("中止しました。")
    except Exception:
        print("設定を完了できません。ゲームを終了してファイルの読み書きが可能か確認してください。")
        sys.exit(1)
