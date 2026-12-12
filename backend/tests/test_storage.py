from __future__ import annotations

import uuid

import pytest

from app.services.storage import (
    LocalDiskStorage,
    StorageError,
    check_key,
    get_storage,
    key_belongs_to_org,
)

ORG_A = uuid.uuid4()
ORG_B = uuid.uuid4()


@pytest.mark.parametrize(
    "bad_key",
    ["", "../etc/passwd", "org/../other/a.jpg", "org//sample/a.jpg", "/leading/slash.jpg", "a b/c.jpg"],
)
def test_check_key_rejects_traversal_and_bad_chars(bad_key):
    with pytest.raises(StorageError):
        check_key(bad_key)


def test_key_belongs_to_org_and_kind_scoping():
    assert key_belongs_to_org(f"{ORG_A}/sample/abc.jpg", ORG_A, kind="sample")
    assert key_belongs_to_org(f"{ORG_A}/planting/abc.jpg", ORG_A, kind="planting")
    assert not key_belongs_to_org(f"{ORG_A}/packs/abc.zip", ORG_A, kind="sample")
    assert not key_belongs_to_org(f"{ORG_B}/sample/abc.jpg", ORG_A, kind="sample")
    assert not key_belongs_to_org(f"{ORG_A}/sample/../packs/abc.zip", ORG_A, kind="sample")
    assert not key_belongs_to_org(f"{ORG_A}/sample/nested/abc.jpg", ORG_A, kind="sample")


def test_local_disk_storage_put_get_delete_and_size_limit(tmp_path):
    store = LocalDiskStorage(tmp_path)
    key = f"{ORG_A}/sample/test.jpg"
    assert not store.exists(key)
    store.put(key, b"hello-bytes", "image/jpeg")
    assert store.exists(key)
    assert store.get(key) == b"hello-bytes"
    assert store.get(key, max_bytes=11) == b"hello-bytes"
    with pytest.raises(StorageError, match="size limit"):
        store.get(key, max_bytes=5)
    assert store.signed_put_url(key, "image/jpeg") is None
    assert store.signed_get_url(key) is None
    store.delete(key)
    assert not store.exists(key)
    with pytest.raises(StorageError, match="not found"):
        store.get(key)


def test_get_storage_requires_matching_endpoint_and_bucket(tmp_path):
    assert isinstance(get_storage("", "", "", "", str(tmp_path)), LocalDiskStorage)
    with pytest.raises(RuntimeError, match="Set both S3_ENDPOINT and S3_BUCKET"):
        get_storage("https://r2.example", "", "k", "s", str(tmp_path))
    with pytest.raises(RuntimeError, match="Set both S3_ENDPOINT and S3_BUCKET"):
        get_storage("", "bucket-only", "k", "s", str(tmp_path))
