"""Checks pieces of prose for the habits that make machine-written pieces read alike.

It changes nothing. Method and sources: ../SKILL.md and ../references/research.md.

    python prose_lint.py draft.md [more.md ...]

A file is split into pieces at its markdown headings (any level); a file with no heading is one piece.
Give it every piece of the project at once, so the openings can be read as a set.
The patterns are English and are a starting set: add the project's own repeated habits to COUNTED.

A piece FAILS when an opening pattern is found in its first two sentences, or when the set-level
rules are broken (two pieces opening with the same three words; too many pieces with one way in).
Everything else is counted and shown, because a contrast or a list of three is sometimes right.
Exit code 1 when anything fails.
"""
import os, re, sys, glob, statistics

HERE = os.path.dirname(os.path.abspath(__file__))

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

def pieces(path):
    out, title, buf = [], None, []
    for line in open(path, encoding="utf8").read().split(chr(10)):
        if re.match(r"#{1,6} ", line):
            if title and any(l.strip() for l in buf): out.append((title, buf))
            title, buf = line.lstrip("#").strip(), []
        else:
            if title is None: title = os.path.basename(path)
            buf.append(line)
    if title and any(l.strip() for l in buf): out.append((title, buf))
    return out

def prose(lines):
    keep = [l for l in lines if l.strip() and " | " not in l and not l.startswith("_") and not l.startswith("[[")]
    return keep

def sentences(text):
    text = re.sub(r"\s+", " ", text)
    return [s.strip() for s in re.split(r"(?<=[.!?])[”\"]?\s+(?=[A-Z“\"])", text) if s.strip()]

def check(path):
    rows = []
    for title, lines in pieces(path):
        paras = prose(lines)
        if not paras: continue
        sents = sentences(" ".join(paras))
        opening = " ".join(sents[:2])
        fails = []
        for name, pat in OPENING:
            for s in sents[:2]:
                if re.search(pat, s, re.I if not pat.startswith("^") else 0):
                    fails.append(name); break
        counted = []
        body = " ".join(paras)
        for name, pat, allow in COUNTED:
            n = len(re.findall(pat, body))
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
        rows.append(dict(file=os.path.basename(path), title=title, first=sents[0], three=" ".join(sents[0].split()[:3]).lower(),
                         fails=fails, counted=counted, shape=shape, words=sum(lens)))
    return rows

def main():
    paths = [q for p in sys.argv[1:] for q in (sorted(glob.glob(p)) or [p])]
    if not paths: raise SystemExit("usage: python prose_lint.py draft.md [more.md ...]")
    rows = [r for p in paths for r in check(p)]
    bad = 0
    seen = {}
    for r in rows:
        if r["three"] in seen: r["fails"].append("opens with the same three words as '%s'" % seen[r["three"]])
        else: seen[r["three"]] = r["title"]
    print("THE LEDGER OF OPENINGS (%d pieces)" % len(rows)); print()
    for r in rows:
        print("  %-48s %s" % (r["title"][:48], r["first"][:110]))
    print()
    for r in rows:
        if not (r["fails"] or r["counted"] or r["shape"]): continue
        print(("FAIL  " if r["fails"] else "note  ") + r["title"] + "  (" + r["file"] + ")")
        for f in r["fails"]: print("      opening: " + f); bad += 1
        for c in r["counted"]: print("      over allowance: " + c)
        for s in r["shape"]: print("      shape: " + s)
    clean = sum(1 for r in rows if not (r["fails"] or r["counted"] or r["shape"]))
    print(); print("%d pieces, %d clean, %d with a failed opening." % (len(rows), clean, sum(1 for r in rows if r["fails"])))
    sys.exit(1 if bad else 0)

main()
