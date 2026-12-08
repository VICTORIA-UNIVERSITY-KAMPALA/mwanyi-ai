"""Split a SQL script into statements, for migrations that run raw SQL.

Understands `--` comments, single-quoted strings, double-quoted identifiers and
dollar-quoted bodies ($$ ... $$ or $tag$ ... $tag$). Not a SQL parser.
"""

from __future__ import annotations

import re

_DOLLAR_TAG = re.compile(r"\$[A-Za-z_]*\$")


def split_sql(script: str) -> list[str]:
    statements: list[str] = []
    buf: list[str] = []
    i, n = 0, len(script)
    while i < n:
        ch = script[i]
        if ch == "-" and script.startswith("--", i):
            end = script.find("\n", i)
            i = n if end == -1 else end  # drop the comment, keep the newline
            continue
        if ch in ("'", '"'):
            end = i + 1
            while end < n:
                if script[end] == ch:
                    if end + 1 < n and script[end + 1] == ch:  # doubled quote
                        end += 2
                        continue
                    break
                end += 1
            buf.append(script[i : end + 1])
            i = end + 1
            continue
        if ch == "$":
            tag = _DOLLAR_TAG.match(script, i)
            if tag:
                close = script.find(tag.group(), tag.end())
                if close == -1:
                    raise ValueError("Unterminated dollar-quoted string")
                end = close + len(tag.group())
                buf.append(script[i:end])
                i = end
                continue
        if ch == ";":
            statement = "".join(buf).strip()
            if statement:
                statements.append(statement)
            buf = []
            i += 1
            continue
        buf.append(ch)
        i += 1
    tail = "".join(buf).strip()
    if tail:
        statements.append(tail)
    return statements
