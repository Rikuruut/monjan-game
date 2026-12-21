"""WebSocketの接続管理。

PC用とスマホ用の接続をそれぞれ保持し、片方からもう片方へ合図を送れるようにする。
接続が切れていても例外でサーバーが止まらないように、送信は常に例外を捕まえる。
"""

from __future__ import annotations

import asyncio
import logging
from typing import Any

from fastapi import WebSocket

from .moods import mood_label

logger = logging.getLogger(__name__)

# 受け付けるロール
ROLE_PC = "pc"
ROLE_PHONE = "phone"


class WSManager:
    """役割(PC / スマホ)ごとにWebSocket接続をまとめて管理する。"""

    def __init__(self) -> None:
        # 同じ役割で複数つながっても動くように集合で持つ
        self._connections: dict[str, set[WebSocket]] = {
            ROLE_PC: set(),
            ROLE_PHONE: set(),
        }
        # PC が いま 新しい 写真を 受け取れるか(接続ごと。2026年12月18日。design/staff-menu-review.md の 高1)。
        # PC の 大画面が 撮影待ちの あいだだけ True を 知らせて くる。知らせて こない PC(古い ページ)は 受け取れる と みなす
        self._photo_gate: dict[WebSocket, bool] = {}
        self._receipts: dict[str, tuple[WebSocket, asyncio.Future]] = {}
        # 最後の PC が「受け取れない」のまま 離れた(前の子が バトルの ページへ 移った など)。
        # バトルの ページは WebSocket に つながないので、次に PC が つながるまで 断る(届いた 写真を だれも 受け取らずに 消えないように)
        self._left_closed = False

    # ------------------------------------------------------------------
    # 接続の出入り
    # ------------------------------------------------------------------
    async def connect(self, role: str, ws: WebSocket) -> None:
        """接続を受け付けて登録する。"""
        await ws.accept()
        self._connections[role].add(ws)
        if role == ROLE_PC:
            self._left_closed = False   # 新しい PC の 知らせで 決める(知らせる まで 受け取れる と みなす)
        logger.info("WebSocket接続: role=%s (現在 pc=%d, phone=%d)",
                    role, self.count(ROLE_PC), self.count(ROLE_PHONE))

        if role == ROLE_PHONE:
            # スマホがつながったことをPCに知らせる
            await self.notify_phone_status()
        else:
            # つないだPCに、今のスマホの接続状態をすぐ伝える
            await self.send_to(ws, {"type": "phone_status",
                                   "connected": self.count(ROLE_PHONE) > 0})

    async def disconnect(self, role: str, ws: WebSocket) -> None:
        """接続を登録から外す。"""
        self._forget(role, ws)
        logger.info("WebSocket切断: role=%s (現在 pc=%d, phone=%d)",
                    role, self.count(ROLE_PC), self.count(ROLE_PHONE))

        if role == ROLE_PHONE:
            await self.notify_phone_status()

    def _forget(self, role: str, ws: WebSocket) -> None:
        """接続を外し、待機中のスマホにも切断を伝える。"""
        for recipient, receipt in self._receipts.values():
            if recipient is ws and not receipt.done():
                receipt.set_result("offline")
        was_open = self._photo_gate.pop(ws, True)
        was_pc = ws in self._connections[ROLE_PC]
        self._connections[role].discard(ws)
        if role == ROLE_PC and was_pc and not self._connections[ROLE_PC]:
            self._left_closed = not was_open

    def count(self, role: str) -> int:
        """その役割の接続数を返す。"""
        return len(self._connections.get(role, ()))

    def phone_connected(self) -> bool:
        """スマホがつながっているか。"""
        return self.count(ROLE_PHONE) > 0

    # ------------------------------------------------------------------
    # 写真を 受け取れるか(PC が 知らせる。高1)
    # ------------------------------------------------------------------
    def set_photo_gate(self, ws: WebSocket, is_open: bool) -> None:
        """その PC が いま 新しい 写真を 受け取れるか(PC の core.js が 変わるたびに 送る)。"""
        if ws in self._connections[ROLE_PC]:
            self._photo_gate[ws] = is_open

    def photo_gate_closed(self) -> bool:
        """PC が つながっていて、どの PC も 写真を 受け取れない(前の子の 体験の とちゅう)とき True。

        PC が 1台も つながっていないときは これまでどおり 受け付ける(False)。ただし 最後の PC が
        受け取れない まま 離れた(前の子が バトル中)ときは、次に PC が つながるまで 断る(True)。
        """
        pcs = self._connections[ROLE_PC]
        if not pcs:
            return self._left_closed
        return not any(self._photo_gate.get(ws, True) for ws in pcs)

    # ------------------------------------------------------------------
    # 送信
    # ------------------------------------------------------------------
    async def send_to(self, ws: WebSocket, message: dict[str, Any]) -> bool:
        """1つの接続へ送る。失敗しても無視する(切断済みなど)。送れたかを返す。"""
        try:
            await ws.send_json(message)
            return True
        except Exception:
            logger.debug("WebSocket送信に失敗(無視)", exc_info=True)
            return False

    async def broadcast(self, role: str, message: dict[str, Any]) -> int:
        """その役割の全接続へ送る。送れなかった接続は外す。送れた件数を返す。"""
        sent = 0
        # 送信中に集合が変わる可能性があるのでコピーしてから回す
        for ws in list(self._connections.get(role, ())):
            if await self.send_to(ws, message):
                sent += 1
            else:
                self._forget(role, ws)
        return sent

    # ------------------------------------------------------------------
    # 仕様で決めたメッセージ
    # ------------------------------------------------------------------
    async def notify_phone_status(self) -> None:
        """スマホの接続状態をPCに知らせる。"""
        await self.broadcast(ROLE_PC, {
            "type": "phone_status",
            "connected": self.phone_connected(),
        })

    async def request_capture(self) -> int:
        """スマホに撮影の合図を送る。送れた件数を返す。

        動物はスマホ側で選ぶので、ここでは渡さない。
        """
        return await self.broadcast(ROLE_PHONE, {
            "type": "capture_request",
        })

    def receiver(self) -> WebSocket | None:
        return next((ws for ws, ready in self._photo_gate.items() if ready), None)

    def receipt(self, ws: WebSocket, photo_id: str, accepted: bool) -> None:
        pending = self._receipts.get(photo_id)
        if pending and pending[0] is ws and not pending[1].done():
            pending[1].set_result("ok" if accepted else "busy")

    async def notify_photo_received(self, photo_id: str, photo_url: str, animal: str, mood: str = "",
                                    *, require_pc=False) -> str:
        """写真が届いたことを、スマホで選ばれた動物・系統と一緒にPCに知らせる(mood_label は PC に出す言葉)。"""
        message = {
            "type": "photo_received",
            "photo_id": photo_id,
            "photo_url": photo_url,
            "animal": animal,
            "mood": mood,
            "mood_label": mood_label(mood) if mood else "",
        }
        if not require_pc:
            await self.broadcast(ROLE_PC, message)
            return "ok"
        # 展示用は撮影待ちの1画面に送り、その画面の受け取りを待つ。
        ws = self.receiver()
        if ws is None:
            return "busy" if self.photo_gate_closed() else "offline"
        receipt = asyncio.get_running_loop().create_future()
        self._receipts[photo_id] = (ws, receipt)
        try:
            async with asyncio.timeout(5):
                if not await self.send_to(ws, message):
                    self._forget(ROLE_PC, ws)
                    return "offline"
                return await receipt
        except TimeoutError:
            return "offline"
        finally:
            self._receipts.pop(photo_id, None)

    async def notify_progress(self, stage: str, **extra: Any) -> None:
        """生成の進み具合をPCに知らせる(ローディングの表示に使う)。

        stage は次のどれか。
          naming  :判定(名前などを考えている)を始めた
          drawing :画像生成を始めた(expected_seconds に、かかる時間の目安を入れる)
          done    :すべて終わった(image_url に、できたモンスターの絵のURLを入れる)
          retake  :撮り直しと判定された
          error   :失敗した
        """
        # PCとスマホの両方に送る(どちらにもローディングを出すため)
        message = {"type": "progress", "stage": stage, **extra}
        await self.broadcast(ROLE_PC, message)
        await self.broadcast(ROLE_PHONE, message)

    async def notify_revealed(self, photo_id: str, image_url: str, name: str = "") -> None:
        """PC の大画面でモンスターが登場し終わったことを、スマホに知らせる(スマホはここで絵と名前を見せる)。

        name は PC で選んだ名前(選ばれていなければ、判定が採用した名前)。
        """
        await self.broadcast(ROLE_PHONE, {"type": "revealed", "photo_id": photo_id, "image_url": image_url, "name": name})

    async def notify_name_chosen(self, photo_id: str, name: str) -> None:
        """名前が決まったことをPCに知らせる(カードの名前を書きかえるため。PC が自分で選んだときも届く)。"""
        await self.broadcast(ROLE_PC, {"type": "name_chosen", "photo_id": photo_id, "name": name})

    async def notify_photo_rejected(self, photo_id: str) -> None:
        """届いた 写真を PC が 受け取らなかった(前の子の 体験の とちゅう)ことを スマホに 知らせる。

        送った スマホは 写真を 残したまま 確認の 画面へ もどり、「おわったら もういちど おくってね」を 出す(phone/photo-capture.js)。
        """
        await self.broadcast(ROLE_PHONE, {"type": "photo_rejected", "photo_id": photo_id})

    async def notify_upload_done(self, photo_id: str) -> None:
        """受け取り完了をスマホに知らせる。"""
        await self.broadcast(ROLE_PHONE, {
            "type": "upload_done",
            "photo_id": photo_id,
        })


# サーバーで1つだけ使う(app/routes/・app/pipeline.py から送る)
ws_manager = WSManager()
