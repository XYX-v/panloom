"""Count rGFA record types. A single enormous line is reported and skipped."""

import gzip
import sys

path = sys.argv[1]
counts: dict[bytes, int] = {}
samples: dict[bytes, bytes] = {}
longest = 0
longest_kind = b""
carry = b""
seen = 0

with gzip.open(path, "rb") as handle:
    while True:
        chunk = handle.read(8 << 20)
        if not chunk and not carry:
            break
        data = carry + chunk
        if chunk and b"\n" not in data and len(data) < 64 << 20:
            carry = data
            continue
        if b"\n" not in data:
            kind = data[:1] or b"?"
            counts[kind] = counts.get(kind, 0) + 1
            longest = max(longest, len(data))
            longest_kind = kind
            samples.setdefault(kind, data[:200])
            print("unterminated", kind, len(data), flush=True)
            carry = b""
            break
        parts = data.split(b"\n")
        carry = parts.pop() if chunk else b""
        for line in parts:
            if not line:
                continue
            kind = line[:1]
            counts[kind] = counts.get(kind, 0) + 1
            seen += 1
            if len(line) > longest:
                longest = len(line)
                longest_kind = kind
            samples.setdefault(kind, line[:220])
        if seen and seen % 2_000_000 < 20000:
            print("progress", seen, {k.decode("ascii", "replace"): v for k, v in counts.items()}, flush=True)

if carry:
    kind = carry[:1] or b"?"
    counts[kind] = counts.get(kind, 0) + 1
    if len(carry) > longest:
        longest = len(carry)
        longest_kind = kind
    samples.setdefault(kind, carry[:220])

print("counts", {k.decode("ascii", "replace"): v for k, v in sorted(counts.items())})
print("longest", longest_kind.decode("ascii", "replace"), longest)
for key, text in samples.items():
    print("sample", key.decode("ascii", "replace"), text[:220].decode("ascii", "replace"))
