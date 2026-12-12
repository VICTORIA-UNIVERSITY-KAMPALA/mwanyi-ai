"""Private object storage for photos and evidence packs (S1).

`LocalDiskStorage` is the development fallback when S3_ENDPOINT is unset.
`S3Storage` targets Cloudflare R2 (or S3-compatible storage) through boto3.
Object keys are stored in the database. Public URLs never are.
"""

from __future__ import annotations

import os
import re
import tempfile
from pathlib import Path
from typing import Protocol

_KEY_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]{0,500}$")
VALID_KINDS = ("sample", "planting", "packs")


class StorageError(Exception):
    pass


def check_key(key: str) -> str:
    if not _KEY_RE.match(key) or ".." in key or "//" in key:
        raise StorageError("Bad object key")
    return key


def key_belongs_to_org(key: str, org_id: object, *, kind: str | None = None) -> bool:
    """Validate key syntax, org prefix, and (when specified) exact subfolder kind.

    Prevents path traversal (`..`) and stops cross-folder key reuse (for example,
    passing an EUDR evidence pack key as a photo key sent to an AI provider).
    """
    try:
        check_key(key)
    except StorageError:
        return False
    parts = key.split("/")
    if len(parts) < 2 or parts[0] != str(org_id):
        return False
    if kind is not None:
        return len(parts) == 3 and parts[1] == kind and bool(parts[2])
    return True


class Storage(Protocol):
    def put(self, key: str, data: bytes, content_type: str) -> None: ...

    def get(self, key: str, *, max_bytes: int | None = None) -> bytes: ...

    def delete(self, key: str) -> None: ...

    def exists(self, key: str) -> bool: ...

    def signed_put_url(self, key: str, content_type: str, expires_seconds: int = 600) -> str | None:
        """A short-lived upload URL, or None if this backend cannot sign URLs."""
        ...

    def signed_get_url(self, key: str, expires_seconds: int = 300) -> str | None:
        """A short-lived download URL, or None if this backend cannot sign URLs."""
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
        fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".tmp-")
        try:
            with os.fdopen(fd, "wb") as handle:
                handle.write(data)
            os.replace(tmp, path)
        except Exception:
            if os.path.exists(tmp):
                os.unlink(tmp)
            raise

    def get(self, key: str, *, max_bytes: int | None = None) -> bytes:
        path = self._path(key)
        if not path.is_file():
            raise StorageError("Object not found")
        if max_bytes is not None and path.stat().st_size > max_bytes:
            raise StorageError("Object exceeds size limit")
        return path.read_bytes()

    def delete(self, key: str) -> None:
        path = self._path(key)
        if path.is_file():
            path.unlink()

    def exists(self, key: str) -> bool:
        return self._path(key).is_file()

    def signed_put_url(self, key: str, content_type: str, expires_seconds: int = 600) -> str | None:
        return None

    def signed_get_url(self, key: str, expires_seconds: int = 300) -> str | None:
        return None


class S3Storage:
    """Private Cloudflare R2 / S3 storage via boto3 (SigV4)."""

    def __init__(self, endpoint: str, bucket: str, access_key: str, secret_key: str) -> None:
        import boto3
        from botocore.config import Config

        if not access_key or not secret_key:
            raise RuntimeError("S3_ACCESS_KEY and S3_SECRET_KEY must be set when S3_ENDPOINT is set")
        self._bucket = bucket
        self._client = boto3.client(
            "s3",
            endpoint_url=endpoint,
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            region_name="auto",
            config=Config(signature_version="s3v4", connect_timeout=10, read_timeout=30),
        )

    def put(self, key: str, data: bytes, content_type: str) -> None:
        from botocore.exceptions import BotoCoreError, ClientError

        try:
            self._client.put_object(
                Bucket=self._bucket, Key=check_key(key), Body=data, ContentType=content_type
            )
        except (ClientError, BotoCoreError) as exc:
            raise StorageError("Failed to store object") from exc

    def get(self, key: str, *, max_bytes: int | None = None) -> bytes:
        from botocore.exceptions import BotoCoreError, ClientError

        clean = check_key(key)
        try:
            if max_bytes is not None:
                head = self._client.head_object(Bucket=self._bucket, Key=clean)
                if int(head.get("ContentLength", 0)) > max_bytes:
                    raise StorageError("Object exceeds size limit")
            resp = self._client.get_object(Bucket=self._bucket, Key=clean)
            body = resp["Body"]
            if max_bytes is not None:
                data = body.read(max_bytes + 1)
                if len(data) > max_bytes:
                    raise StorageError("Object exceeds size limit")
                return data
            return body.read()
        except StorageError:
            raise
        except ClientError as exc:
            code = exc.response.get("Error", {}).get("Code", "")
            if code in ("NoSuchKey", "404", "NotFound"):
                raise StorageError("Object not found") from exc
            raise StorageError("Storage read failed") from exc
        except BotoCoreError as exc:
            raise StorageError("Storage read failed") from exc

    def delete(self, key: str) -> None:
        from botocore.exceptions import BotoCoreError, ClientError

        try:
            self._client.delete_object(Bucket=self._bucket, Key=check_key(key))
        except (ClientError, BotoCoreError) as exc:
            raise StorageError("Storage delete failed") from exc

    def exists(self, key: str) -> bool:
        from botocore.exceptions import BotoCoreError, ClientError

        try:
            self._client.head_object(Bucket=self._bucket, Key=check_key(key))
            return True
        except ClientError as exc:
            code = exc.response.get("Error", {}).get("Code", "")
            if code in ("NoSuchKey", "404", "NotFound"):
                return False
            raise StorageError("Storage head check failed") from exc
        except BotoCoreError as exc:
            raise StorageError("Storage head check failed") from exc

    def signed_put_url(self, key: str, content_type: str, expires_seconds: int = 600) -> str | None:
        from botocore.exceptions import BotoCoreError, ClientError

        try:
            return self._client.generate_presigned_url(
                "put_object",
                Params={"Bucket": self._bucket, "Key": check_key(key), "ContentType": content_type},
                ExpiresIn=expires_seconds,
            )
        except (ClientError, BotoCoreError) as exc:
            raise StorageError("Failed to sign upload URL") from exc

    def signed_get_url(self, key: str, expires_seconds: int = 300) -> str | None:
        from botocore.exceptions import BotoCoreError, ClientError

        try:
            return self._client.generate_presigned_url(
                "get_object",
                Params={"Bucket": self._bucket, "Key": check_key(key)},
                ExpiresIn=expires_seconds,
            )
        except (ClientError, BotoCoreError) as exc:
            raise StorageError("Failed to sign download URL") from exc


def get_storage(endpoint: str, bucket: str, access_key: str, secret_key: str, local_dir: str) -> Storage:
    if bool(endpoint) != bool(bucket):
        raise RuntimeError("Set both S3_ENDPOINT and S3_BUCKET, or leave both empty for local storage.")
    if endpoint and bucket:
        return S3Storage(endpoint, bucket, access_key, secret_key)
    return LocalDiskStorage(local_dir)
