"""Private object storage for photos and evidence packs (S1).

Not in the docs' service list, but evidence packs and photos need somewhere to
live. `LocalDiskStorage` is the development fallback when S3_ENDPOINT is unset.
`S3Storage` targets Cloudflare R2 through boto3 and is UNVERIFIED against R2.
Object keys are stored in the database. Public URLs never are.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Protocol

_KEY_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]{0,500}$")


class StorageError(Exception):
    pass


def check_key(key: str) -> str:
    if not _KEY_RE.match(key) or ".." in key or "//" in key:
        raise StorageError("Bad object key")
    return key


def key_belongs_to_org(key: str, org_id: object) -> bool:
    """Every object key starts with the owning org's id. Checked before any read."""
    return key.startswith(f"{org_id}/")


class Storage(Protocol):
    def put(self, key: str, data: bytes, content_type: str) -> None: ...

    def get(self, key: str) -> bytes: ...

    def exists(self, key: str) -> bool: ...

    def signed_put_url(self, key: str, content_type: str, expires_seconds: int = 600) -> str | None:
        """A short-lived upload URL, or None if this backend cannot sign URLs."""
        ...


class LocalDiskStorage:
    def __init__(self, root: str | Path) -> None:
        self._root = Path(root).resolve()

    def _path(self, key: str) -> Path:
        path = (self._root / check_key(key)).resolve()
        if not path.is_relative_to(self._root):
            raise StorageError("Bad object key")
        return path

    def put(self, key: str, data: bytes, content_type: str) -> None:
        path = self._path(key)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)

    def get(self, key: str) -> bytes:
        path = self._path(key)
        if not path.is_file():
            raise StorageError("Object not found")
        return path.read_bytes()

    def exists(self, key: str) -> bool:
        return self._path(key).is_file()

    def signed_put_url(self, key: str, content_type: str, expires_seconds: int = 600) -> str | None:
        return None


class S3Storage:
    """UNVERIFIED: not exercised against Cloudflare R2. Check the endpoint form,
    `region_name="auto"` and presigned PUT behaviour before go-live."""

    def __init__(self, endpoint: str, bucket: str, access_key: str, secret_key: str) -> None:
        import boto3

        self._bucket = bucket
        self._client = boto3.client(
            "s3",
            endpoint_url=endpoint,
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            region_name="auto",
        )

    def put(self, key: str, data: bytes, content_type: str) -> None:
        self._client.put_object(Bucket=self._bucket, Key=check_key(key), Body=data, ContentType=content_type)

    def get(self, key: str) -> bytes:
        try:
            return self._client.get_object(Bucket=self._bucket, Key=check_key(key))["Body"].read()
        except self._client.exceptions.NoSuchKey as exc:
            raise StorageError("Object not found") from exc

    def exists(self, key: str) -> bool:
        from botocore.exceptions import ClientError

        try:
            self._client.head_object(Bucket=self._bucket, Key=check_key(key))
            return True
        except ClientError:
            return False

    def signed_put_url(self, key: str, content_type: str, expires_seconds: int = 600) -> str | None:
        return self._client.generate_presigned_url(
            "put_object",
            Params={"Bucket": self._bucket, "Key": check_key(key), "ContentType": content_type},
            ExpiresIn=expires_seconds,
        )


def get_storage(endpoint: str, bucket: str, access_key: str, secret_key: str, local_dir: str) -> Storage:
    if endpoint and bucket:
        return S3Storage(endpoint, bucket, access_key, secret_key)
    return LocalDiskStorage(local_dir)
