# -*- coding: utf-8 -*-
"""可选工具：把原始词表 txt 转成网页可直接加载的 vocab.js。
使用网页不需要运行本脚本；仅当你要更新词表时才用。
用法：python build_vocab.py <词表txt路径>
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
POS_RE = re.compile(r'^((?:[a-z]+\.&\s*[a-z]+\.)|(?:[a-z]+\.))\s*')
BRACKET_RE = re.compile(r'^(.*?)\s*\[([^\]]*)\]\s*(.*)$')
PAREN_RE = re.compile(r'^([^()]*)\(([A-Za-z]+)\)([^()]*)$')


def expand(part: str):
    """A(B)C -> ['AC', 'ABC']; otherwise [part]"""
    part = part.strip()
    m = PAREN_RE.match(part)
    if m:
        a, b, c = m.groups()
        return [x.strip() for x in (a + c, a + b + c) if x.strip()]
    return [part] if part else []


def head_forms(head: str):
    head = re.sub(r'\s+\d+\s*$', '', head.strip())  # "alight 1" -> "alight"
    head = head.replace('ˈ', "'").replace('’', "'")
    head = re.sub(r'\s+', ' ', head)
    forms = []
    for part in re.split(r'[,，]\s*', head):
        for f in expand(part):
            if f and f not in forms:
                forms.append(f)
    return forms


FIXUPS = {"coup dˈé tat(s)": "coup d'état(s)"}


def parse(line: str):
    m = BRACKET_RE.match(line)
    if m:
        head, phonetic, rest = m.group(1), m.group(2).strip(), m.group(3).strip()
    else:
        # 4 条无音标的缩写词条，如 "add-on n. ..."
        parts = line.split(None, 1)
        head, phonetic, rest = parts[0], '', (parts[1] if len(parts) > 1 else '')
    head = FIXUPS.get(head, head)
    forms = head_forms(head)
    if not forms:
        return None
    # 源文件里少量变体写在了释义开头："，bobsled [..] n. 大雪橇"
    alt = re.match(r"^[,，]\s*([A-Za-z][A-Za-z\-']*)\s*(?:\[[^\]]*\])?\s*(.*)$", rest)
    if alt:
        for f in head_forms(alt.group(1)):
            if f not in forms:
                forms.append(f)
        rest = alt.group(2).strip()
    # 括注如 "(abbre for ...)" "(pl ...)" "(also ...)" 之后才是词性
    note = ''
    nm = re.match(r'^(\((?:abbre|pl|also|cap)[^)]*\))\s*(.*)$', rest, re.I)
    if nm:
        note, rest = nm.group(1) + ' ', nm.group(2).strip()
    pos = ''
    pm = POS_RE.match(rest)
    if pm:
        pos = pm.group(1).replace(' ', '')
        rest = note + rest[pm.end():].strip()
    else:
        rest = note + rest
    extra = ''
    if '||' in rest:
        rest, extra = (x.strip() for x in rest.split('||', 1))
    return [forms, phonetic, pos, rest.strip(), extra]


def main():
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'source-vocab.txt'
    text = src.read_text(encoding='utf-8-sig')
    rows = [r for line in text.splitlines() if (r := parse(line.strip()))]
    payload = 'window.VOCAB_DATA=' + json.dumps(rows, ensure_ascii=False, separators=(',', ':')) + ';\n'
    payload = payload.replace('</', '<\\/')
    out = ROOT / 'vocab.js'
    out.write_text(payload, encoding='utf-8')
    print(f'entries={len(rows)} forms={sum(len(r[0]) for r in rows)} bytes={out.stat().st_size} -> {out}')


if __name__ == '__main__':
    main()
