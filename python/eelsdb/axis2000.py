"""Headers of aXis2000 `.xas` and Corex `.os` files: `* Key: value` lines above columns of numbers. Stdlib only."""

import re

from eelsdb._elements import SYMBOLS

# Keep in step with SHELLS in worker/public/submit.js and worker/src/submit/form.ts.
SHELLS = {"1s": "K", "2s": "L1", "2p": "L2,3", "2p1/2": "L2", "2p3/2": "L3", "3s": "M1", "3p": "M2,3", "3d": "M4,5"}
KEY_ALIASES = {"alpha form la": "alpha formula"}


def parse(text):
    """Header fields (lower-case keys), the column-label line and the numeric rows of one file.

    `* Key: value` starts a field; `*` and two or more spaces continue it. Separators and a bare `*` end it.
    A repeated key keeps its last non-empty value.
    """
    header, labels, rows, key = {}, "", [], None
    for line in text.splitlines():
        s = line.strip()
        if not s:
            continue
        if s.startswith("*"):
            if "E (e" in s:
                labels, key = s, None
            elif key and re.match(r"\*\s{2,}\S", s):
                header[key] = f"{header.get(key, '')} {' '.join(s[1:].split())}".strip()
            elif m := re.match(r"\*\s*([A-Za-z][A-Za-z. ]*?)\s*:(.*)", s):
                key = KEY_ALIASES.get(m[1].lower(), m[1].lower())
                if value := " ".join(m[2].split()):
                    header[key] = value
            else:
                key = None
            continue
        try:
            rows.append([float(v) for v in s.replace(",", " ").split()])
        except ValueError:
            # Some files have a column-tag row ("x  3y  1y") before the data.
            continue
    return header, labels, rows


def edges(text):
    """'Si2p 2s' -> [('Si', 'L2,3'), ('Si', 'L1')]; '01s' is O 1s."""
    out, element = [], None
    for sym, shell in re.findall(r"([A-Z][a-z]?|0)?\s*(2p[13]/2|[123][spd])", text):
        element = ("O" if sym == "0" else sym) or element
        if element in SYMBOLS and (element, SHELLS[shell]) not in out:
            out.append((element, SHELLS[shell]))
    return out
