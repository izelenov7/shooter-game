"""Minimal PDF text extractor: inflate content streams and pull text show operators.

Usage: python pdf_text.py <file.pdf>
"""

import re
import sys
import zlib
from pathlib import Path

TEXT_OPS = re.compile(rb"\((?:\\.|[^()\\])*\)\s*T[jJ]")
LITERAL = re.compile(rb"\(((?:\\.|[^()\\])*)\)")


def unescape(raw: bytes) -> str:
    out = bytearray()
    i = 0
    while i < len(raw):
        ch = raw[i]
        if ch == 0x5C and i + 1 < len(raw):
            nxt = raw[i + 1]
            mapping = {0x6E: 0x0A, 0x72: 0x0D, 0x74: 0x09, 0x62: 0x08, 0x66: 0x0C,
                       0x28: 0x28, 0x29: 0x29, 0x5C: 0x5C}
            if nxt in mapping:
                out.append(mapping[nxt])
                i += 2
                continue
            if 0x30 <= nxt <= 0x37:
                oct_digits = raw[i + 1:i + 4]
                j = 0
                while j < len(oct_digits) and 0x30 <= oct_digits[j] <= 0x37:
                    j += 1
                out.append(int(oct_digits[:j], 8) & 0xFF)
                i += 1 + j
                continue
            out.append(nxt)
            i += 2
            continue
        out.append(ch)
        i += 1
    return out.decode("latin-1", "replace")


def streams(data: bytes):
    for m in re.finditer(rb"stream\r?\n", data):
        start = m.end()
        end = data.find(b"endstream", start)
        if end == -1:
            continue
        yield data[start:end]


def main() -> int:
    path = Path(sys.argv[1])
    data = path.read_bytes()
    chunks = []
    for raw in streams(data):
        try:
            content = zlib.decompress(raw)
        except zlib.error:
            content = raw
        found = TEXT_OPS.findall(content)
        if found:
            pieces = []
            for op in found:
                lit = LITERAL.search(op)
                if lit:
                    pieces.append(unescape(lit.group(1)))
            chunks.append(" ".join(pieces))
    if not chunks:
        print("# no text operators found (font may use hex/CID encoding)")
        return 1
    print("\n".join(chunks))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
