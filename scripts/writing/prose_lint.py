"""The project's copy of prose_lint.py, from the owner's writing skill, writing-without-tells.

It changes nothing. The skill, its method and its sources are in .claude/skills/writing-without-tells/
(SKILL.md, references/research.md). This copy keeps the skill's patterns word for word
(test/prose-lint.test.ts holds it to that) and adds what this press needs, each part marked "Project:":

  --counted FILE  extra counted habits, read at run time. The shelf keeps the press's own in
                  voice/counted.json, so no editorial phrasing enters this public repository:
                  {"counted": [{"name": "...", "pattern": "...", "allowance": 1, "pieces": 1}]}.
                  "allowance" is per piece, as in COUNTED. "pieces", if given, is how many pieces of
                  the whole run may use the habit before it is shown under ACROSS THE SET.
                  "from" may say where the habit came from; the script does not read it.
  --against PATH  approved pieces, a file or a pattern, as often as needed. They are listed among the
                  openings and take part in the set rules, but their own findings are not printed and
                  do not fail the run.
  The shelf's own files are read as they are: a plain-text draft (a paragraph a line, <i> and <b>), an
  introduction sheet (its rule line, italic note and signature left out), a glossary draft (a piece
  per "<b>Head.</b>" entry) and a list of notes in JSON (a piece per note).

    python3 scripts/writing/prose_lint.py [--counted counted.json] [--against 'books/*/introduction.md'] draft.txt [more ...]

A markdown file is split into pieces at its headings (any level); a file with no heading is one piece.
Give it every piece of the project at once, so the openings can be read as a set.

A piece FAILS when an opening pattern is found in its first two sentences, or when it opens with the
same three words as a piece before it. Everything else is counted and shown, because a contrast or a
list of three is sometimes right. Exit code 1 when a piece fails; 2 when a file cannot be read.
"""
import argparse, glob, json, os, re, statistics, sys

# Fatal in the first two sentences of a piece.
OPENING = [
 ("looks back at what was read", r"\byou have just (read|seen|finished)\b|\bas (you|we) (have )?(just )?(seen|read|saw)\b|\b(preceding|foregoing|previous|last) (chapter|section|pages?)\b|\b(chapter|table|section) above\b"),
 ("says what a text does", r"^(The|This|That|These|Each|Every) (\S+ ){0,3}(chapters?|sections?|tables?|text|passage|book|conjurations?|figures?)\b[^.]{0,80}\b(gives?|lists?|calls?|names?|tells?|describes?|assigns?|sets? out|prints?|opens?|ends?|comes?|come)\b"),
 ("announces what the piece will do", r"\b(this|these) (page|note|passage|section|piece)s? (supplies|supply|explains?|gives?|sets? out|shows?|covers?|will)\b|\b(in )?what follows\b|\bhere follows\b|\bbelow (is|are)\b|\bneeds? a word\b|\ba word (on|about)\b|\bbefore (you begin|going further)\b|\b(we|I) (will|shall)\b|\blet us\b|\bit (is|will be) (worth|useful|necessary|helpful) to\b|\bis what [^.]{0,40}(supplies|explains|gives)\b"),
 ("names the gap", r"\b(it|he|the (chapter|text|author|book)|Agrippa) does not (say|tell|explain|give|mention|state)\b|\bleft unsaid\b|\bis silent on\b|\bleaves? out\b|\btakes? for granted\b"),
 ("counts ahead", r"(?<!the )\b(two|three|several|a few|both)( of them| of these)? (things|points|matters|questions|need|needs)\b"),
]
# Counted anywhere; shown, and a piece is marked when it goes over the allowance.
COUNTED = [
 ("unnamed practitioners (those who / most who / nobody who / many ...)", r"\b(Those|Most|Many|Some|Nobody|None|People) who\b|\bMany (do|prefer|begin|come|renew)\b|\bMost (take|leave|keep)\b", 2),
 ("not X but Y / rather than", r"\bnot (only|just|merely)\b|\bnot [^.,;]{1,40},? but\b|\brather than\b", 2),
 ("which is to say / that is to say", r"\b(which|that) is to say\b", 1),
 ("will serve / serves", r"\b(will serve|serves|serve)\b", 1),
 ("directions about the book (the table gives, the next page, below)", r"\b(The|the) (first|second|third|next) (table|page|section)\b|\bthe table (gives|shows|that follows|below)\b|\bthe next page\b", 1),
 ("serves as / stands as", r"\b(serves|stands) as\b", 0),
 ("an unnamed witness brought in (a man who kept a journal, one maker, a teacher of ...)", r"\b(A|One|An|Two) (man|woman|maker|makers|writer|teacher|worker|astrologer|sorcerer|expert|researcher|user|customer)\b", 2),
 ("I would ...", r"\bI would\b", 1),
 ("long dashes", "[—–]", 0),
]
CLOSERS = r"^(So|Thus|In short|That is why|With that|Whatever)\b"

# Project: how the shelf's own files are read.
RULE = re.compile(r"^\s*(-{3,}|\*{3,}|_{3,})\s*$")  # a markdown rule line
NOTE = re.compile(r"^\s*\*[^*]+\*\s*$")  # a line that is all one italic note
TAGS = re.compile(r"</?(i|b|sc)>|\*+")  # our own tags, and markdown emphasis
ENTRY = re.compile(r"^<b>(.+?)\.?</b>\s*")  # a glossary entry's head
STOP = re.compile(r"[.!?:;][\"'”’)\]]*\s*$")  # a line that ends a sentence
FIELDS = ("name", "pattern", "allowance", "pieces", "from")


def refuse(message):
    print(message, file=sys.stderr)
    sys.exit(2)


def pieces(path):
    if path.endswith(".json"):
        return notes(path)
    out, title, buf = [], None, []
    for line in open(path, encoding="utf8").read().split(chr(10)):
        entry = ENTRY.match(line)  # Project: a glossary entry is a piece of its own
        if re.match(r"#{1,6} ", line) or entry:
            if title and any(l.strip() for l in buf): out.append((title, buf))
            title, buf = (entry.group(1), [line[entry.end():]]) if entry else (line.lstrip("#").strip(), [])
        else:
            if title is None: title = os.path.basename(path)
            buf.append(line)
    if title and any(l.strip() for l in buf): out.append((title, buf))
    return out


def notes(path):
    """Project: a list of notes, as voice.mjs check reads it: a piece per note."""
    try:
        with open(path, encoding="utf8") as f: items = json.load(f)
    except ValueError as e:
        refuse("%s is not JSON: %s" % (path, e))
    if not isinstance(items, list) or not all(isinstance(n, dict) and isinstance(n.get("text"), str) for n in items):
        refuse('%s is not a list of notes, each with a "text"' % path)
    return [(str(n.get("noteId") or n.get("blockId") or "note %d" % i), n["text"].split(chr(10)))
            for i, n in enumerate(items, 1)]


def unsigned(lines):
    """Project: a piece without its signature: a last line of four words or fewer, set apart by a
    blank line, that does not end a sentence."""
    filled = [i for i, l in enumerate(lines) if l.strip()]
    if len(filled) > 1:
        last = filled[-1]
        if len(lines[last].split()) <= 4 and not STOP.search(lines[last]) and not lines[last - 1].strip():
            return lines[:last]
    return lines


def prose(lines):
    keep = [l for l in unsigned(lines) if l.strip() and " | " not in l and not l.startswith("_") and not l.startswith("[[")]
    keep = [TAGS.sub("", l) for l in keep if not RULE.match(l) and not NOTE.match(l)]  # Project
    return [l for l in keep if l.strip()]


def sentences(text):
    text = re.sub(r"\s+", " ", text)
    return [s.strip() for s in re.split(r"(?<=[.!?])[”\"]?\s+(?=[A-Z“\"])", text) if s.strip()]


def check(path, habits):
    rows = []
    for title, lines in pieces(path):
        paras = prose(lines)
        if not paras: continue
        sents = sentences(" ".join(paras))
        fails = []
        for name, pat in OPENING:
            for s in sents[:2]:
                if re.search(pat, s, re.I if not pat.startswith("^") else 0):
                    fails.append(name); break
        counted, uses = [], {}
        body = " ".join(paras)
        for name, pat, allow, _ in habits:
            n = uses[name] = len(re.findall(pat, body))
            if n > allow: counted.append("%s: %d (allowance %d)" % (name, n, allow))
        lens = [len(s.split()) for s in sents]
        shape = []
        if len(lens) >= 6:
            if statistics.pstdev(lens) < 5: shape.append("sentences all much of a length (spread %.1f words)" % statistics.pstdev(lens))
            if not any(n <= 7 for n in lens) or not any(n >= 26 for n in lens):
                shape.append("no short sentence (7 words or fewer) or no long one (26 or more)")
        last = sents[-1]
        if re.search(CLOSERS, last): shape.append("last sentence opens like a summing-up: " + last[:60])
        firsts = [s.split()[0] for s in sents]
        for i in range(len(firsts) - 2):
            if firsts[i] == firsts[i+1] == firsts[i+2] and firsts[i] not in ("The", "A"):
                shape.append("three sentences running begin '%s'" % firsts[i]); break
        rows.append(dict(file=path, title=title, first=sents[0], three=" ".join(sents[0].split()[:3]).lower(),
                         fails=fails, counted=counted, shape=shape, words=sum(lens), uses=uses))
    return rows


def load_counted(path):
    """Project: the extra counted habits in a JSON file, every one checked before any piece is read."""
    try:
        with open(path, encoding="utf8") as f: data = json.load(f)
    except (OSError, ValueError) as e:
        refuse("cannot read the counted habits in %s: %s" % (path, e))
    items = data.get("counted") if isinstance(data, dict) else None
    if not isinstance(items, list): refuse('%s has no "counted" list' % path)
    out, names = [], {name for name, _, _ in COUNTED}
    for i, h in enumerate(items, 1):
        at = "%s, habit %d" % (path, i)
        if not isinstance(h, dict): refuse(at + " is not an object")
        odd = sorted(set(h) - set(FIELDS))
        if odd: refuse("%s has an unknown field: %s (the fields are %s)" % (at, ", ".join(odd), ", ".join(FIELDS)))
        name, pat = h.get("name"), h.get("pattern")
        if not isinstance(name, str) or not name.strip(): refuse(at + ' has no "name"')
        if name in names: refuse('%s: the name "%s" is used twice' % (at, name))
        names.add(name)
        if not isinstance(pat, str) or not pat: refuse(at + ' has no "pattern"')
        try:
            if re.search(pat, "") is not None: refuse('%s: its "pattern" matches nothing at all, so it would count everywhere' % at)
        except re.error as e:
            refuse('%s: its "pattern" is not a regular expression (%s)' % (at, e))
        for key in ("allowance", "pieces"):
            v = h.get(key)
            if (key == "allowance" or v is not None) and not (type(v) is int and v >= 0):
                refuse('%s: its "%s" is not a whole number, 0 or more' % (at, key))
        out.append((name, pat, h["allowance"], h.get("pieces")))
    return out


def files(patterns):
    out = [q for p in patterns for q in (sorted(glob.glob(p)) or [p])]
    for p in out:
        if not os.path.isfile(p): refuse("no such file: " + p)
    return out


def main():
    ap = argparse.ArgumentParser(prog="prose_lint.py", description="Checks prose for the habits that make machine-written pieces read alike.")
    ap.add_argument("pieces", nargs="*", metavar="piece")
    ap.add_argument("--counted", metavar="FILE", help="extra counted habits, in JSON")
    ap.add_argument("--against", action="append", default=[], metavar="PATH", help="approved pieces, read for the set rules only")
    a = ap.parse_args()
    paths = files(a.pieces)
    if not paths: refuse("usage: python3 scripts/writing/prose_lint.py [--counted FILE] [--against PATH] draft.md [more.md ...]")
    mine = {os.path.realpath(p) for p in paths}
    approved = [p for p in files(a.against) if os.path.realpath(p) not in mine]
    habits = [(n, p, allow, None) for n, p, allow in COUNTED] + (load_counted(a.counted) if a.counted else [])
    rows = [dict(r, approved=True) for p in approved for r in check(p, habits)]
    rows += [dict(r, approved=False) for p in paths for r in check(p, habits)]
    titles = [r["title"] for r in rows]
    for r in rows:  # Project: a heading every introduction shares is named by its folder instead
        where = os.path.basename(os.path.dirname(os.path.abspath(r["file"])))
        r["label"] = r["title"] if titles.count(r["title"]) == 1 else where + "/" + os.path.basename(r["file"])
    bad = 0
    seen = {}
    for r in rows:
        if r["three"] in seen: r["fails"].append("opens with the same three words as '%s'" % seen[r["three"]])
        else: seen[r["three"]] = r["label"]
    new = [r for r in rows if not r["approved"]]
    print("THE LEDGER OF OPENINGS (%d pieces%s)" % (len(rows), ": %d new, marked >, and %d approved" % (len(new), len(rows) - len(new)) if approved else ""))
    print()
    for r in rows:
        print("%s%-48s %s" % ("  " if r["approved"] or not approved else "> ", r["label"][:48], r["first"][:110]))
    print()
    for r in new:
        if not (r["fails"] or r["counted"] or r["shape"]): continue
        print(("FAIL  " if r["fails"] else "note  ") + r["title"] + "  (" + r["file"] + ")")
        for f in r["fails"]: print("      opening: " + f); bad += 1
        for c in r["counted"]: print("      over allowance: " + c)
        for s in r["shape"]: print("      shape: " + s)
    across = []  # Project: a counted habit with "pieces" is counted across the whole set too
    for name, _, _, most in habits:
        if most is None: continue
        users = [r for r in rows if r["uses"][name]]
        if len(users) > most and any(not r["approved"] for r in users):
            across.append("%s: in %d pieces (allowance %d): %s" % (name, len(users), most, ", ".join(r["label"] for r in users)))
    if across:
        print(); print("ACROSS THE SET")
        for line in across: print("  note  " + line)
    clean = sum(1 for r in new if not (r["fails"] or r["counted"] or r["shape"]))
    print(); print("%d pieces, %d clean, %d with a failed opening." % (len(new), clean, sum(1 for r in new if r["fails"]))
                   + (" %d approved pieces read for the set rules." % (len(rows) - len(new)) if approved else ""))
    sys.exit(1 if bad else 0)

main()
