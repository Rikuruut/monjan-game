"""PC 2台の つなぎ(app/pc_link.py・/api/pc-link/*。2026年12月16日。仕様は ../design/card-number-hub.md)のテスト。

API(OpenAI)は 呼ばない(料金0円)。2台目から 1台目への 通信は pc_link._call を 差しかえた「仮の 1台目」で 試す
(本物の ソケットで 2つの サーバーを つなぐ 確かめは テストの外で した)。
"""

import json
import threading
import time

import pytest
from fastapi.testclient import TestClient

import app.main as main
from app import config, pc_link, printing, storage
from app.gallery import gallery_entries
from app.printing import PrintQueue, SHEET_PDF_NAME
from tests.helpers import make_output, upload

KEY = "test-link-key-0123456789"


@pytest.fixture
def client():
    return TestClient(main.app)


def as_main(monkeypatch):
    monkeypatch.setenv("PC_LINK", "main")
    monkeypatch.setenv("MAIN_PC_URL", "")
    monkeypatch.setenv("PC_LINK_KEY", KEY)


def as_sub(monkeypatch, url="http://192.168.0.10:8000"):
    monkeypatch.setenv("PC_LINK", "sub")
    monkeypatch.setenv("MAIN_PC_URL", url)
    monkeypatch.setenv("PC_LINK_KEY", KEY)


def rid(n):
    return f"{n:032x}"


def card_of(name):
    result = storage.read_result(config.OUTPUTS_DIR / name)
    assert result is not None
    return result["card"]


def set_card(name, card):
    path = config.OUTPUTS_DIR / name / "result.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    data["card"] = card
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")


class FakeMain:
    """仮の 1台目(番号係)。止める・返事を なくす・何回目から 断る を 決められる。"""

    def __init__(self):
        self.up = True
        self.issued = {}
        self.last = 0
        self.lose_next = 0        # この回数だけ 番号は 出すが 返事を なくす(2台目は 時間切れ)
        self.fail_after = None    # この回数 答えたら 止まる
        self.answers = 0
        self.bodies = []
        self.role = "main"
        self.pc = "main-pc"

    def issue(self, request_id):
        if request_id not in self.issued:
            self.last += 1
            self.issued[request_id] = self.last
        return self.issued[request_id]

    def call(self, method, path, body=None, timeout=2.0):
        if not self.up or (self.fail_after is not None and self.answers >= self.fail_after):
            raise RuntimeError("1台目に つながりません(仮)")
        if path == "/api/pc-link/hello":
            return {"role": self.role, "pc": self.pc, "last_no": self.last}
        assert path == "/api/pc-link/number" and method == "POST"
        self.bodies.append(body)
        no = self.issue(body["request_id"])
        if self.lose_next:
            self.lose_next -= 1
            raise RuntimeError("1台目に つながりません(timed out)")
        self.answers += 1
        return {"no": no}


@pytest.fixture
def fake_main(monkeypatch):
    fake = FakeMain()
    monkeypatch.setattr(pc_link, "_call", fake.call)
    return fake


def generate(client):
    photo_id = upload(client, animal="ゴリラ")["photo_id"]
    data = client.post("/api/generate", data={"photo_id": photo_id}).json()
    assert data["ok"] is True, data
    return photo_id, data["output_dir"]


# ---- PC_LINK=off(ふだん)----

def test_off_is_the_old_numbering(client):
    for want in (1, 2):
        _, out = generate(client)
        assert card_of(out) == {"no": want}               # 印(linked・request_id)は 付けない
    assert not pc_link.book.path().exists()                 # 帳面も 作らない
    assert pc_link.startup_lines() == [] and pc_link.config_problems() == []


# ---- 1台目の 帳面 ----

def test_ledger_gives_unique_numbers_under_load(monkeypatch):
    as_main(monkeypatch)
    got = []
    lock = threading.Lock()

    def worker(i):
        no = pc_link.book.issue(rid(i), "pc")
        with lock:
            got.append(no)

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(1, 51)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(got) == list(range(1, 51))
    assert pc_link.book.last() == 50
    assert not list(config.OUTPUTS_DIR.glob(".card-numbers.json.*.tmp"))   # 書きかけは 残らない


def test_same_request_gets_same_number_and_survives_restart(monkeypatch):
    as_main(monkeypatch)
    assert pc_link.book.issue(rid(1), "sub") == 1
    assert pc_link.book.issue(rid(1), "sub") == 1            # 返事が 消えて 頼み直しても 同じ
    restarted = pc_link.NumberBook()                         # サーバーを 起動し直した(2日目も 同じ)
    assert restarted.issue(rid(1), "sub") == 1
    assert restarted.issue(rid(2), "main") == 2
    with pytest.raises(ValueError):
        restarted.issue("../evil", "sub")


def test_lost_ledger_never_reuses_numbers(monkeypatch):
    as_main(monkeypatch)
    make_output("20270116_100000")
    set_card("20270116_100000", {"no": 12, "linked": True, "request_id": rid(1)})   # 1台目の 自分の カード
    pc_link.book.path().unlink(missing_ok=True)
    assert pc_link.book.issue(rid(2), "main") == 13           # 帳面が なくても 残っている No. の つづき
    # 2台目が 添える「もらった いちばん大きい No.」も 見る(1台目の outputs/ に ない 番号)
    pc_link.book.path().unlink()
    assert pc_link.book.issue(rid(3), "sub", known_max=40) == 41
    # 届いた 公開用の カードの No. も 見る
    pc_link.book.path().unlink()
    monkeypatch.setattr("app.publish.inbox_numbers", lambda: [3, 55])
    assert pc_link.book.issue(rid(4), "sub") == 56
    # おかしな known_max は 使わない
    assert pc_link.book.issue(rid(5), "sub", known_max=10 ** 9) == 57


def test_broken_ledger_is_kept_aside(monkeypatch):
    as_main(monkeypatch)
    make_output("20270116_100000")
    set_card("20270116_100000", {"no": 7, "linked": True, "request_id": rid(1)})
    pc_link.book.path().write_text("{ 書きかけ", encoding="utf-8")
    assert pc_link.book.issue(rid(2), "main") == 8
    assert len(list(config.OUTPUTS_DIR.glob("card-numbers.broken-*.json"))) == 1
    assert json.loads(pc_link.book.path().read_text(encoding="utf-8"))["last"] == 8


def test_main_numbers_its_own_cards(client, monkeypatch):
    as_main(monkeypatch)
    _, out = generate(client)
    card = card_of(out)
    assert card["no"] == 1 and card["linked"] is True and len(card["request_id"]) == 32
    assert pc_link.book.last() == 1


# ---- 1台目の 受け口 ----

def test_number_endpoint_checks_key_and_role(client, monkeypatch):
    as_main(monkeypatch)
    url = "/api/pc-link/number"
    body = {"request_id": rid(9), "pc": "PC-2", "known_max": 0}
    assert client.post(url, json=body).status_code == 403
    assert client.post(url, json=body, headers={pc_link.KEY_HEADER: "wrong-key-0123456789"}).status_code == 403
    assert client.post(url, json={**body, "request_id": "abc"}, headers={pc_link.KEY_HEADER: KEY}).status_code == 400
    res = client.post(url, json=body, headers={pc_link.KEY_HEADER: KEY})
    assert res.status_code == 200 and res.json() == {"no": 1}
    assert client.post(url, json=body, headers={pc_link.KEY_HEADER: KEY}).json() == {"no": 1}
    status = client.get("/api/pc-link/status").json()
    assert status["role"] == "main" and status["last_no"] == 1 and "PC-2" in status["seen"]
    hello = client.get("/api/pc-link/hello", headers={pc_link.KEY_HEADER: KEY}).json()
    assert hello["role"] == "main" and hello["last_no"] == 1
    # 1台目でない PC は 番号を 出さない(2台目の URL が 自分・もう1台の 2台目を 指していても かぶらない)
    as_sub(monkeypatch)
    assert client.post(url, json={**body, "request_id": rid(10)}, headers={pc_link.KEY_HEADER: KEY}).status_code == 409
    monkeypatch.setenv("PC_LINK", "off")
    assert client.post(url, json={**body, "request_id": rid(10)}, headers={pc_link.KEY_HEADER: KEY}).status_code == 409   # つないでいない PC も 出さない
    # 短い 合いことばは 合っていても 使わない
    as_main(monkeypatch)
    monkeypatch.setenv("PC_LINK_KEY", "short")
    assert client.post(url, json=body, headers={pc_link.KEY_HEADER: "short"}).status_code == 403


# ---- 2台目 ----

def test_sub_gets_numbers_from_main(client, monkeypatch, fake_main):
    as_sub(monkeypatch)
    _, a = generate(client)
    fake_main.issue(rid(100))                # 1台目の 自分の カード
    _, b = generate(client)
    assert card_of(a)["no"] == 1 and card_of(a)["linked"] is True
    assert card_of(b)["no"] == 3
    assert fake_main.bodies[-1]["known_max"] == 1             # もらった いちばん大きい No. を 添える
    assert pc_link.filler.status()["connected"] is True


def test_sub_goes_pending_and_fills_in_order(client, monkeypatch, fake_main):
    as_sub(monkeypatch)
    fake_main.up = False
    pa, a = generate(client)                 # 1台目が 止まっていても 誕生は 進む
    _, b = generate(client)
    for out in (a, b):
        card = card_of(out)
        assert card["no"] is None and card["pending"] is True and len(card["request_id"]) == 32
    assert client.get("/api/card-data/" + pa).json()["no"] is None          # カードは No.----
    assert [e["no"] for e in gallery_entries(config.OUTPUTS_DIR)] == [None, None]
    assert pc_link.filler.fill() == 0                         # つながらないあいだは 埋めない
    assert pc_link.status()["pending"] == 2 and pc_link.status()["connected"] is False

    fake_main.up = True
    fake_main.issue(rid(100))                # 止まっていたあいだに 1台目が 1枚 作った
    assert pc_link.filler.fill() == 2
    assert card_of(a)["no"] == 2 and card_of(b)["no"] == 3     # 作った 順に
    assert "pending" not in card_of(a) and card_of(a)["linked"] is True
    assert client.get("/api/card-data/" + pa).json()["no"] == 2
    assert pc_link.pending_folders(config.OUTPUTS_DIR) == []


def test_new_card_does_not_overtake_pending(client, monkeypatch, fake_main):
    as_sub(monkeypatch)
    fake_main.up = False
    _, a = generate(client)
    fake_main.up = True
    _, b = generate(client)                  # 1台目は もどったが 前の カードが 番号まち
    assert card_of(b)["pending"] is True and fake_main.bodies == []
    pc_link.filler.fill()
    assert (card_of(a)["no"], card_of(b)["no"]) == (1, 2)


def test_lost_answer_does_not_skip_numbers(client, monkeypatch, fake_main):
    as_sub(monkeypatch)
    fake_main.lose_next = 1                  # 1台目は 出したが 返事が 届かない
    _, a = generate(client)
    assert card_of(a)["pending"] is True and fake_main.last == 1
    pc_link.filler.fill()
    assert card_of(a)["no"] == 1 and fake_main.last == 1      # 同じ 頼みの ID なので 同じ 番号(飛ばない)
    _, b = generate(client)
    assert card_of(b)["no"] == 2


def test_fill_stops_at_first_failure(client, monkeypatch, fake_main):
    as_sub(monkeypatch)
    fake_main.up = False
    _, a = generate(client)
    _, b = generate(client)
    fake_main.up = True
    fake_main.fail_after = 1                 # 1枚 答えたら 止まる
    assert pc_link.filler.fill() == 1
    assert card_of(a)["no"] == 1 and card_of(b)["pending"] is True
    fake_main.fail_after = None
    assert pc_link.filler.fill() == 1 and card_of(b)["no"] == 2


def test_wait_for_number(client, monkeypatch, fake_main):
    as_sub(monkeypatch)
    fake_main.up = False
    _, a = generate(client)
    start = time.monotonic()
    assert pc_link.filler.wait_for_number(a, timeout=0.3) is None             # 来なければ 待つのを やめる
    assert time.monotonic() - start >= 0.3
    fake_main.up = True
    timer = threading.Timer(0.2, pc_link.filler.fill)
    timer.start()
    try:
        assert pc_link.filler.wait_for_number(a, timeout=5) == 1
    finally:
        timer.join()
    assert pc_link.filler.wait_for_number(a, timeout=0) == 1                  # 付いていれば すぐ


def test_hello_finds_wrong_settings(monkeypatch, fake_main):
    as_sub(monkeypatch)
    assert pc_link.hello()["role"] == "main"
    fake_main.role = "sub"                   # 指した先が 1台目に なっていない
    with pytest.raises(RuntimeError, match="1台目"):
        pc_link.hello()
    fake_main.role = "main"
    fake_main.pc = pc_link.pc_name()         # 自分を 指している
    with pytest.raises(RuntimeError, match="自身"):
        pc_link.hello()


def test_config_problems_and_banner(monkeypatch):
    monkeypatch.setenv("PC_LINK", "sub")
    problems = pc_link.config_problems()
    assert any("PC_LINK_KEY" in p for p in problems) and any("MAIN_PC_URL" in p for p in problems)
    assert any(line.startswith("  !! ") for line in pc_link.startup_lines())
    monkeypatch.setenv("PC_LINK", "both")    # 知らない値は off で 動き、知らせる
    assert pc_link.link_role() == "off" and "PC_LINK=both" in pc_link.config_problems()[0]
    as_main(monkeypatch)
    assert pc_link.config_problems() == [] and "1台目" in pc_link.startup_lines()[0]
    as_sub(monkeypatch, "192.168.0.10:8000")  # http:// が ない
    assert pc_link.main_pc_url() == "" and any("MAIN_PC_URL" in p for p in pc_link.config_problems())


# ---- 刷る(D1:番号まちは 最大 90秒 待ち、来なければ No.---- で 刷る)----

def make_queue(wait):
    made = []

    def make_pdf(out_name):
        path = config.OUTPUTS_DIR / out_name / SHEET_PDF_NAME
        path.write_bytes(b"%PDF-1.4")
        made.append(out_name)
        return path

    q = PrintQueue(autostart=False, make_pdf=make_pdf, send=lambda *a, **k: None, wait_number=wait)
    q.made = made
    return q


def test_print_waits_for_number(monkeypatch):
    monkeypatch.setenv("PRINT_MODE", "pdf")
    make_output("20270116_100000")
    set_card("20270116_100000", {"no": None, "pending": True, "request_id": rid(1)})
    asked = []

    def wait(name, timeout):
        asked.append((name, timeout))
        set_card(name, {"no": 9, "linked": True, "request_id": rid(1)})
        return 9

    q = make_queue(wait)
    q.submit("20270116_100000", None, "ゴリシザー")
    q.drain()
    assert asked[0][0] == "20270116_100000" and 0 < asked[0][1] <= pc_link.PRINT_WAIT_SECONDS
    job = q.jobs()[0]
    assert job["status"] == printing.SAVED and job["no"] == 9 and q.made == ["20270116_100000"]


def test_print_gives_up_waiting(monkeypatch):
    monkeypatch.setenv("PRINT_MODE", "pdf")
    make_output("20270116_100000")
    set_card("20270116_100000", {"no": None, "pending": True, "request_id": rid(1)})
    seen = []

    def wait(name, timeout):
        seen.append(q.jobs()[0]["status"])   # 待っているあいだは「番号まち」
        return None

    q = make_queue(wait)
    q.submit("20270116_100000", None, "ゴリシザー")
    q.drain()
    job = q.jobs()[0]
    assert seen == [printing.WAITING] and printing.WAITING in printing.ACTIVE
    assert job["status"] == printing.SAVED and job["no"] is None and job["number_missing"] is True
    assert q.made == ["20270116_100000"]       # No.---- の まま 刷る(子供を 待たせない)


def test_print_does_not_wait_for_numbered_card(monkeypatch):
    monkeypatch.setenv("PRINT_MODE", "pdf")
    make_output("20270116_100000")
    q = make_queue(lambda name, timeout: pytest.fail("番号の ある カードは 待たない"))
    q.submit("20270116_100000", 1, "ゴリシザー")
    q.drain()
    assert q.jobs()[0]["status"] == printing.SAVED
