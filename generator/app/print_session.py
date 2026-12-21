"""実機への送信許可。プロセスをまたいで保存せず、同じ日の同じ出力先だけに使う。"""
from __future__ import annotations

import threading
from datetime import date

from . import config, winprint
from .env import env_str


def configured() -> str:
    mode = env_str("PRINT_MODE", lower=True)
    return mode if mode in ("printer", "pdf") else "off"


PREFERENCE = config.BASE_DIR / "operations" / "printer.txt"


def choices():
    return {
        env_str("HOME_PRINTER") or "EPSON7E2C67 (EP-808A Series)": "家用",
        env_str("SCHOOL_PRINTER") or "Canon TS3700 series": "学校用",
    }


def printer_name() -> str:
    return session.selected or env_str("PRINTER_NAME")


def destination() -> str:
    return winprint.resolve_printer(printer_name())


class PrintSession:
    def __init__(self):
        self._lock = threading.Lock()
        self._generation = 0
        self._destination = ""
        self._day = None
        self._reason = ""
        try:
            saved = PREFERENCE.read_text(encoding="utf-8").strip()
        except (OSError, UnicodeError):
            saved = ""
        self.selected = saved if saved in choices() else ""

    def select(self, name: str, generation: int):
        with self._lock:
            if self._generation != generation or self._destination:
                raise RuntimeError("印刷状態が変わりました。停止中に選択してください。")
            if configured() != "printer" or name not in choices():
                raise RuntimeError("このプリンターは選択できません。")
            PREFERENCE.parent.mkdir(parents=True, exist_ok=True)
            temp = PREFERENCE.with_suffix(".tmp")
            temp.write_text(name, encoding="utf-8")
            temp.replace(PREFERENCE)
            self.selected = name
            self._generation += 1
            self._reason = ""

    def stop(self, reason="", generation=None):
        with self._lock:
            if generation is not None and generation != self._generation:
                return
            self._generation += 1
            self._destination = ""
            self._reason = reason

    def snapshot(self):
        with self._lock:
            if self._destination and self._day != date.today():
                self._generation += 1
                self._destination = ""
                self._reason = "日付が変わりました。印刷をもう一度開始してください。"
            return self._generation, self._destination, self._reason

    def start(self, expected: str, generation: int):
        if configured() != "printer":
            raise RuntimeError("PRINT_MODE=printer のときだけ開始できます。")
        name = destination()
        if not name or name != expected:
            raise RuntimeError("出力先が変わりました。もう一度確認してください。")
        # Windowsへの問い合わせ中も、停止操作や画面表示は待たせない。
        winprint.check_ready(name, require_empty=True)
        with self._lock:
            if self._generation != generation or self._destination:
                raise RuntimeError("印刷状態が変わりました。もう一度確認してください。")
            self._generation += 1
            self._day = date.today()
            self._destination = name
            self._reason = ""

    def mode(self):
        mode = configured()
        version, target, _ = self.snapshot()
        return ("off" if mode == "printer" and not target else mode), version

    def check(self, generation: int):
        current, target, _ = self.snapshot()
        if current != generation or not target or configured() != "printer":
            raise RuntimeError("印刷が停止または切り替わったため、この依頼は送りません。")
        try:
            if destination() != target:
                raise RuntimeError("出力先が変わりました。")
            winprint.check_ready(target)
        except Exception as exc:
            self.stop(str(exc), generation)
            raise
        if self.snapshot()[0] != generation:
            raise RuntimeError("印刷を停止したため、この依頼は送りません。")
        return target


session = PrintSession()
