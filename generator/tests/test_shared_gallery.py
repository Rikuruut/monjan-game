import json
from unittest.mock import Mock

from PIL import Image
import pytest

from app import cloud_sync, config, management, operations, publish, shared_gallery, sharing
from tests.test_cloud_sync import FakeCloud, KEY, device


def register(monkeypatch,tmp_path,letter):
    device(monkeypatch,tmp_path,letter)
    path=operations.DB.with_name("sync-profile.json")
    path.write_text(json.dumps(dict(url="https://monjan-sync.monjan-event-9de0ed.workers.dev",
                                    device=letter,token="x"*40)))
    monkeypatch.setenv("MONJAN_SYNC","true")
    monkeypatch.setenv("PUBLISH_MODE","cloudflare")
    monkeypatch.setenv("PUBLISH_PROJECT","monjan-publish")
    monkeypatch.setenv("PUBLISH_URL","https://legacy.pages.dev/")
    monkeypatch.setenv("PUBLISH_ALSO","https://other.pages.dev/")
    monkeypatch.setenv("PUBLISH_TAG","b")


def decide(state):
    management.refresh()
    row=management.records("0001","9999")["monsters"][0]
    management.change_sharing(KEY,state,row["revision"])


def render(target):
    Image.new("RGB",(80,100),"orange").save(config.OUTPUTS_DIR/target/"card.png")


def test_common_site_and_revocation(monkeypatch,tmp_path):
    cloud=FakeCloud()
    a,b=cloud.client("A"),cloud.client("B")
    register(monkeypatch,tmp_path,"B")
    monkeypatch.setattr(publish,"render_card_png",render)
    assert publish.publish_mode()=="off"
    assert publish.publish_sources()==[] and publish.publish_url()==shared_gallery.SITE
    for state in ["pending","local","allow","exhibit"]:
        decide(state)
        cloud_sync.sync_once(b)
        assert cloud.cards==[] and not any(k.startswith("covers/") for _,k in cloud.art)
        assert publish.public_card_link(KEY) is None
    decide("public")
    cloud_sync.sync_once(b)
    assert len(cloud.cards)==1 and "PRIVATE" not in str(cloud.cards)
    assert set(cloud.cards[0])=={"target","card","element","name","no"}
    slug=publish.public_card_link(KEY)["slug"]
    assert slug!=publish.card_slug({"id":KEY,"no":1})
    register(monkeypatch,tmp_path,"A")
    decide("public")
    monkeypatch.setattr(cloud_sync,"Remote",lambda settings:a)
    deploy=Mock(return_value="ok")
    publisher=publish.Publisher(render=render,deploy=deploy)
    assert publisher.sync(True)["count"]==2
    index=json.loads((publish.site_dir()/"cards.json").read_bytes())
    assert {r["id"] for r in index["cards"]}=={slug,"20261220-0001"}
    assert index["sources"]==[] and index["tag"]==""
    assert deploy.call_count==1
    register(monkeypatch,tmp_path,"B")
    decide("local")
    cloud_sync.sync_once(b)
    assert cloud.cards==[]
    register(monkeypatch,tmp_path,"A")
    assert publisher.sync(True)["count"]==1
    assert not (publish.site_dir()/"cards"/(slug+".webp")).exists()
    assert deploy.call_count==2


def test_missing_or_corrupt_data_never_deploys(monkeypatch,tmp_path):
    register(monkeypatch,tmp_path,"A")
    cloud=FakeCloud()
    a=cloud.client("A")
    monkeypatch.setattr(cloud_sync,"Remote",lambda settings:a)
    cloud.cards=[dict(target=KEY,no=1,name="test",element="water",card="a"*64)]
    cloud.art["B","covers/"+"a"*64]=b"bad"
    deploy=Mock()
    with pytest.raises(ValueError):
        publish.Publisher(deploy=deploy).sync(True)
    deploy.assert_not_called()
    monkeypatch.setenv("MONJAN_SYNC","false")
    assert publish.publish_mode()=="off"


def test_old_web_settings_disabled_while_registered(monkeypatch,tmp_path):
    register(monkeypatch,tmp_path,"B")
    monkeypatch.setenv("MONJAN_SYNC","false")
    assert publish.publish_mode()=="off"
    assert publish.publish_sources()==[]
    assert publish.public_card_link(KEY) is None
    operations.DB.with_name("sync-profile.json").write_text("{}")
    assert publish.publish_mode()=="off"
