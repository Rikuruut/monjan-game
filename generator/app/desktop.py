"""Windows の起動用 exe から、ゲーム画面とサーバーを一緒に開閉する。"""
import logging
import os
import subprocess
import threading
import time
from pathlib import Path

import uvicorn

from . import config, kiosk
from .main import app
from .net_utils import port_in_use


def wait_for_handoff(browser: Path) -> None:
    """Edge が既存のゲーム用プロセスに画面を渡した場合、その窓の終了を待つ。"""
    if os.name != "nt":
        return
    # 通常の Edge や Chrome と区別するため、専用プロフィールを完全一致で調べる。
    script = r"""
    $ErrorActionPreference = 'Stop'
    $profileArg = '(?:^|\s)"?--user-data-dir="?' + [regex]::Escape($env:MONJAN_PROFILE) + '"?(?:\s|$)'
    $until = [DateTime]::UtcNow.AddSeconds(4)
    do {
        $windows = @(Get-CimInstance Win32_Process -Filter "Name='$env:MONJAN_BROWSER'" |
            Where-Object { $_.CommandLine -match $profileArg -and $_.CommandLine -notmatch '--type=' } |
            ForEach-Object { Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue } |
            Where-Object { $_.MainWindowHandle -ne 0 })
        if ($windows.Count) {
            do {
                Start-Sleep -Milliseconds 400
                $windows = @($windows | Where-Object {
                    $_.Refresh()
                    !$_.HasExited -and $_.MainWindowHandle -ne 0
                })
            } while ($windows.Count)
            exit 0
        }
        Start-Sleep -Milliseconds 300
    } while ([DateTime]::UtcNow -lt $until)
    """
    if browser.name.lower() not in {"msedge.exe", "chrome.exe"}:
        return
    powershell = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    subprocess.run(
        [str(powershell), "-NoProfile", "-NonInteractive", "-Command", script],
        env=dict(os.environ, MONJAN_PROFILE=str(kiosk.PROFILE_DIR), MONJAN_BROWSER=browser.name),
        creationflags=subprocess.CREATE_NO_WINDOW, check=True,
    )


class DesktopServer(uvicorn.Server):
    def __init__(self, browser: Path):
        super().__init__(uvicorn.Config(app, host="0.0.0.0", port=config.PORT))
        self.browser = browser
        self.exit_code = 0

    async def startup(self, sockets=None):
        await super().startup(sockets=sockets)
        if not self.started or self.should_exit:
            return
        # ブラウザの起動待ちで HTTP の受付を止めない。
        threading.Thread(target=self._launch, daemon=True).start()

    def _launch(self):
        url = f"http://127.0.0.1:{self.config.port}/battle/"
        try:
            started = time.monotonic()
            process = subprocess.Popen(
                kiosk.kiosk_args(self.browser, url),
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
            )
            self._watch(process, started)
        except (OSError, subprocess.SubprocessError):
            self.exit_code = 22
        finally:
            self.should_exit = True

    def _watch(self, process, started):
        if process.wait() != 0:
            self.exit_code = 22
        elif time.monotonic() - started < kiosk.HANDOFF_SECONDS:
            wait_for_handoff(self.browser)


def main() -> int:
    if port_in_use(config.PORT):
        return 20
    if not kiosk.kiosk_enabled():
        return 23
    browser = kiosk.find_browser()
    if browser is None or not browser.is_file():
        return 21
    server = DesktopServer(browser)
    server.run()
    return server.exit_code if server.started else 1


if __name__ == "__main__":
    code = main()
    # 通常起動と同じく、終了時にバックグラウンド作業を待ち続けない。
    logging.shutdown()
    os._exit(code)
