"""実機への送信許可。プロセスをまたいで保存せず、同じ日の同じ出力先だけに使う。"""
from __future__ import annotations

import threading
from datetime import date

from . import winprint
from .env import env_str


def configured() -> str:
    mode = env_str("PRINT_MODE", lower=True)
    return mode if mode in ("printer", "pdf") else "off"


def destination() -> str:
    return winprint.resolve_printer(env_str("PRINTER_NAME"))


class PrintSession:
    def __init__(self):
        self._lock = threading.Lock()
        self._generation = 0
        self._destination = ""
        self._day = None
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
