"""The specimen sheet of the house font, for the owner to approve.

    python3 scripts/house-font/specimen.py <sources-folder> <out-folder>

<sources-folder> holds sources.json and the crops it names (crops/<name>.png):
for each sign, the crop of the page it was drawn from, the book, the leaf,
how it was made and whether it was compared with its page. Those crops come
from the books, so the folder lives on the shelf (imprint/house-font/) or in a
scratch folder, never in this repository; so does the sheet this writes:
specimen-<n>.png pages and specimen.pdf.
"""

import functools
import json
import sys
import unicodedata
from pathlib import Path

from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

import signs as rules  # this folder: the bar's height and weight

ROOT = Path(__file__).resolve().parents[2]
HOUSE = ROOT / "public/fonts/libri-vetus-house/LibriVetusHouse-Regular.ttf"
CASLON = ROOT / "node_modules/@expo-google-fonts/libre-caslon-text/400Regular/LibreCaslonText_400Regular.ttf"
GARAMOND = ROOT / "node_modules/@expo-google-fonts/eb-garamond/400Regular/EBGaramond_400Regular.ttf"
FACES = ROOT / "node_modules/@expo-google-fonts"
# The book face and Cardo in each style, for section 8.
STYLES = {
    "regular": (CASLON, FACES / "cardo/400Regular/Cardo_400Regular.ttf"),
    "italic": (
        FACES / "libre-caslon-text/400Regular_Italic/LibreCaslonText_400Regular_Italic.ttf",
        FACES / "cardo/400Regular_Italic/Cardo_400Regular_Italic.ttf",
    ),
    "bold": (FACES / "libre-caslon-text/700Bold/LibreCaslonText_700Bold.ttf", FACES / "cardo/700Bold/Cardo_700Bold.ttf"),
}
W, H, M = 1700, 2200, 90  # a page at 200 dots to the inch, and its margin
RAQM = ImageFont.Layout.RAQM
CASLON_CMAP = TTFont(CASLON).getBestCmap()


def font(path, px):
    return ImageFont.truetype(str(path), px, layout_engine=RAQM)


def mixed(d, x, y, text, px, features=None):
    """Caslon text; anything Caslon cannot draw, and barred letters, from the house font."""
    fc, fh = font(CASLON, px), font(HOUSE, px)
    i = 0
    while i < len(text):
        j = i + 1
        house = ord(text[i]) not in CASLON_CMAP or (j < len(text) and text[j] == "̄")
        if house:
            while j < len(text) and (text[j] == "̄" or (ord(text[j]) not in CASLON_CMAP and text[j] != " ")):
                j += 1
        seg, f = text[i:j], (fh if house else fc)
        d.text((x, y), seg, font=f, fill=0, anchor="ls")
        x += d.textlength(seg, font=f)
        i = j
    return x


class Sheet:
    def __init__(self, out):
        self.out, self.pages = out, []
        self.new()

    def new(self):
        self.page = Image.new("L", (W, H), 255)
        self.d = ImageDraw.Draw(self.page)
        self.y = M
        self.pages.append(self.page)

    def room(self, h):
        if self.y + h > H - M:
            self.new()

    def heading(self, text):
        self.room(120)
        self.d.text((M, self.y + 50), text, font=font(CASLON, 46), fill=0, anchor="ls")
        self.y += 90

    def note(self, text, px=24, gap=34):
        f = font(CASLON, px)
        words, line = text.split(), ""
        for w in words + [None]:
            if w is not None and self.d.textlength(f"{line} {w}", font=f) < W - 2 * M:
                line = f"{line} {w}".strip()
                continue
            self.room(gap)
            self.d.text((M, self.y + px), line, font=f, fill=90, anchor="ls")
            self.y += gap
            line = w or ""

    def save(self):
        self.out.mkdir(parents=True, exist_ok=True)
        for n, p in enumerate(self.pages, 1):
            p.save(self.out / f"specimen-{n}.png")
        self.pages[0].save(self.out / "specimen.pdf", save_all=True, append_images=self.pages[1:], resolution=200)


def signs(sheet, src, sources):
    sheet.heading("1. Each sign beside the page it was drawn from")
    sheet.note("Left: the page, as scanned. Right: the new sign in a line of Libre Caslon Text.")
    for s in sources:
        crop_h = 150
        sheet.room(crop_h + 110)
        y = sheet.y
        if s.get("crop"):
            im = Image.open(src / s["crop"]).convert("L")
            im = im.resize((round(im.width * crop_h / im.height), crop_h))
            im = im.crop((0, 0, min(im.width, 760), crop_h))
            sheet.page.paste(im, (M, y))
        else:
            sheet.d.rectangle((M, y, M + 760, y + crop_h), outline=170)
            missing = "printed by no edition" if s.get("leaf") == "none" else "page not reached"
            sheet.d.text((M + 20, y + 85), missing, font=font(CASLON, 28), fill=120, anchor="ls")
        mixed(sheet.d, M + 800, y + 105, f"word {s['glyph']} word", 72)
        sheet.y = y + crop_h + 8
        cps = " ".join(f"U+{ord(c):04X}" for c in s["glyph"] if c not in " ")
        sheet.note(f"{cps}  {s['book']}, leaf {s['leaf']}. {s['made']}.", 22, 30)
        sheet.note(f"Compared with its page: {s['compared']}", 22, 44)


def letters(sheet):
    sheet.heading("2. Small capitals, raised letters and Russian letters")
    rows = [
        ("Libre Caslon Text, capitals", "ABCDEFGHIJKLMNOPQRSTUVWXYZ", None, CASLON),
        ("house font, small capitals", "abcdefghijklmnopqrstuvwxyz", ["smcp"], HOUSE),
        ("Libre Caslon Text, lower case", "abcdefghijklmnopqrstuvwxyz", None, CASLON),
        ("house font, small capitals", "ÆŒ&ÀÉÎÕÜÇÑ", ["c2sc"], HOUSE),
        ("Libre Caslon Text", "ÆŒ&ÀÉÎÕÜÇÑ", None, CASLON),
    ]
    for label, text, feats, path in rows:
        sheet.note(label)
        sheet.room(90)
        sheet.d.text((M, sheet.y + 66), text, font=font(path, 62), fill=0, anchor="ls", features=feats)
        sheet.y += 96
    sheet.note("Small capitals and lower case together")
    sheet.room(90)
    x = M
    for word, feats in (("Hamlet", None), ("Hamlet", ["smcp", "c2sc"]), ("xhamlet", None)):
        f = font(HOUSE, 62)
        sheet.d.text((x, sheet.y + 66), word, font=f, fill=0, anchor="ls", features=feats)
        x += sheet.d.textlength(word, font=f, features=feats) + 40
    sheet.y += 100
    sheet.note("Raised letters, each after a Caslon capital, then the Caslon lower case")
    raised = "ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖ𐞥ʳˢᵗᵘᵛʷˣʸᶻ"
    sheet.room(90)
    mixed(sheet.d, M, sheet.y + 66, "M" + raised, 62)
    sheet.y += 90
    sheet.room(90)
    mixed(sheet.d, M, sheet.y + 66, "Mʳ Sᵗ Dʳ   Mr St Dr", 62)
    sheet.y += 100
    sheet.note("Russian letters: the house font, then Caslon's own T e p and a line of Latin")
    sheet.room(100)
    mixed(sheet.d, M, sheet.y + 70, "Т е и н р ф ы    Тенерифы    Tep Hamburg nи", 66)
    sheet.y += 110


def paragraph(sheet):
    sheet.heading("3. In a paragraph (made-up text)")
    lines = [
        "The diagram sets the triangle △, the star ⛤ and the double",
        "triangle ✡ in a row, with the svastika 卐 and 卍 beside them;",
        "the ankh ☥, the point in the circle ⊙ and the barred circle ⦶",
        "follow, then the cross ✕, the cube unfolded ✚ and the cross ✠.",
        "The monogram ⳨, the wedge ∨, the mouth 𓂋, the syllable ॐ,",
        "the loop ➰, the lens ⬭ and the boxed sign △⃞ close the list.",
        "The cross ⊕ and the crossed circle ⊗, the three points ∴, the",
        "double F Ⅎ, a minute of arc 7° 7′, and x → ∞ were in Cardo.",
        "As numerals, F̄ and K̄ stand for thousands, and 9̄0̄0̄ for more;",
        "the letter was signed by Mʳ Brown and dated at Sᵗ Albans.",
    ]
    for px, lead in ((40, 58), (24, 34)):
        for line in lines:
            sheet.room(lead)
            mixed(sheet.d, M, sheet.y + px, line, px)
            sheet.y += lead
        sheet.y += 30


def heads(sheet):
    sheet.heading("4. Running heads and headings in small capitals")
    for text in ("The Book of the Hidden Light", "Chapter the Third", "Of the Seven Rays & their Order"):
        for label, path in (("house font", HOUSE), ("EB Garamond", GARAMOND)):
            sheet.note(label, 22, 30)
            sheet.room(70)
            sheet.d.text((M, sheet.y + 48), text, font=font(path, 48), fill=0, anchor="ls", features=["smcp", "c2sc"])
            sheet.d.text((M + 900, sheet.y + 48), text, font=font(path, 28), fill=0, anchor="ls", features=["smcp"])
            sheet.y += 74
        sheet.y += 20


def bar_widths(sheet, src):
    sheet.heading("5. The bar over a letter: as built, and at 60%")
    sheet.note(
        "Top: the page, eight letters of The Theosophical Glossary (leaves 121, 170, 198, 248, 320, 360, "
        "376, 387). Measured, its bar spans 82% to 108% of the letter, 96% on average. Middle: the house "
        "font as built, 86% of the letter. Bottom: the same letters with a bar of 60%."
    )
    crop = src / "crops" / "barred-widths.png"
    if crop.exists():
        im = Image.open(crop).convert("L")
        im = im.resize((W - 2 * M, round(im.height * (W - 2 * M) / im.width)))
        sheet.room(im.height + 20)
        sheet.page.paste(im, (M, sheet.y))
        sheet.y += im.height + 20
    letters, px = "FKMPTVXZ", 96
    house = font(HOUSE, px)
    for label, share in (("house font, as built", None), ("a bar of 60%", 0.6)):
        sheet.note(label)
        sheet.room(px + 50)
        x, base = M, sheet.y + px + 20
        for ch in letters:
            if share is None:
                sheet.d.text((x, base), ch + "\u0304", font=house, fill=0, anchor="ls")
            else:
                sheet.d.text((x, base), ch, font=house, fill=0, anchor="ls")
                x0, _, x1, _ = sheet.d.textbbox((x, base), ch, font=house, anchor="ls")
                half = (x1 - x0) * share / 2
                mid = (x0 + x1) / 2
                top = base - (rules.BAR_Y + rules.BAR_THICK) * px / 1000
                bottom = base - rules.BAR_Y * px / 1000
                sheet.d.rectangle((mid - half, top, mid + half, bottom), fill=0)
            x += sheet.d.textlength(ch, font=house) + 60
        sheet.y += px + 50


def russian(sheet):
    sheet.heading("6. The Russian alphabet")
    sheet.note(
        "Capitals and small letters of the house font, then its small capitals, then Libre Caslon "
        "Text's Latin letters of the same shapes, which the Russian ones are made from or beside."
    )
    rows = [
        ("house font, capitals", "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ", None, HOUSE),
        ("house font, small letters", "абвгдеёжзийклмнопрстуфхцчшщъыьэюя", None, HOUSE),
        ("house font, small capitals", "абвгдеёжзийклмнопрстуфхцчшщъыьэюя", ["smcp"], HOUSE),
        ("Libre Caslon Text", "ABCEHKMOPTX  aceopxy  Hamburg", None, CASLON),
    ]
    for label, text, feats, path in rows:
        sheet.note(label)
        sheet.room(90)
        size = 50 if len(text) > 30 else 62
        sheet.d.text((M, sheet.y + 66), text, font=font(path, size), fill=0, anchor="ls", features=feats)
        sheet.y += 96
    sheet.note("In a line of Libre Caslon Text (made-up text)")
    for line in (
        "The island the Russians call Тенерифы, and Москва, Щедрый and",
        "Юность, are set here beside Hamburg, Paris and the Hidden Lodge.",
    ):
        sheet.room(60)
        mixed(sheet.d, M, sheet.y + 44, line, 44)
        sheet.y += 62


def every_small_cap(sheet):
    sheet.heading("7. A small capital for every letter Libre Caslon Text draws")
    sheet.note(
        "Each small letter under smcp (the few with no small capital, each with its reason, are listed in "
        "test/house-font-letters.test.ts), then headings in Sanskrit set in small capitals."
    )
    house = TTFont(HOUSE)
    smcp = {}
    for record in house["GSUB"].table.FeatureList.FeatureRecord:
        if record.FeatureTag == "smcp":
            for index in record.Feature.LookupListIndex:
                for table in house["GSUB"].table.LookupList.Lookup[index].SubTable:
                    smcp.update(getattr(table, "mapping", {}))
    cmap = house.getBestCmap()
    letters = sorted(set(CASLON_CMAP) | {ord(c) for c in "ṇṃḷṝḹṁ"})
    lower = "".join(chr(c) for c in letters if chr(c).islower() and cmap.get(c) in smcp)
    f = font(HOUSE, 52)
    line = ""
    for ch in lower:
        if sheet.d.textlength(line + ch, font=f, features=["smcp"]) > W - 2 * M:
            sheet.room(70)
            sheet.d.text((M, sheet.y + 52), line, font=f, fill=0, anchor="ls", features=["smcp"])
            sheet.y += 70
            line = ""
        line += ch
    sheet.room(70)
    sheet.d.text((M, sheet.y + 52), line, font=f, fill=0, anchor="ls", features=["smcp"])
    sheet.y += 90
    for text in ("Prāṇāyāma and the Ṛṣis of the Āryāvarta", "Of Śiva, Kṛṣṇa and the Mahātmās"):
        sheet.room(80)
        sheet.d.text((M, sheet.y + 56), text, font=font(HOUSE, 56), fill=0, anchor="ls", features=["smcp"])
        sheet.y += 80


@functools.cache
def _cmap(path):
    return TTFont(path).getBestCmap()


def faced(d, x, y, text, px, face, chain, typed=None):
    """Text in face; a letter it lacks, with its marks, from the first font in
    chain that has them all, as the engine's fallback sets it; a letter typed
    with its mark, from the first in typed if given (the house font, any style)."""
    clusters = []
    for ch in text:
        if clusters and unicodedata.category(ch).startswith("M"):
            clusters[-1] += ch
        else:
            clusters.append(ch)
    runs = []
    for c in clusters:
        path = face
        if c != " " and not all(ord(ch) in _cmap(face) for ch in c):
            order = typed if typed and len(c) > 1 else chain
            path = next((p for p in order if all(ord(ch) in _cmap(p) for ch in c)), face)
        if runs and runs[-1][1] == path:
            runs[-1][0] += c
        else:
            runs.append([c, path])
    for seg, path in runs:
        f = font(path, px)
        d.text((x, y), seg, font=f, fill=0, anchor="ls")
        x += d.textlength(seg, font=f)
    return x


def sanskrit_in_text(sheet):
    sheet.heading("8. Sanskrit letters in running text: Cardo, and the house font")
    sheet.note(
        "Your ruling of 12 December 2026: the Sanskrit letters move to the house font, in regular text. "
        "Each pair of lines is set in Libre Caslon Text. The six letters it lacks, and their capitals (the "
        "first row below), come from Cardo in the first line of each pair, as they did, and from the house "
        "font in the second, as they do now. The letters Caslon has (the second row) are its own in both. "
        "A book whose own face has a letter keeps it. Made-up text."
    )
    sheet.y += 16
    for row in ("ṇ ṃ ḷ ṝ ḹ ṁ   Ṇ Ṃ Ḷ Ṝ Ḹ Ṁ", "ā ī ū ṛ ṭ ḍ ṣ ś ḥ ṅ ñ   Ā Ī Ū Ṛ Ṭ Ḍ Ṣ Ś Ḥ Ṅ Ñ"):
        sheet.room(60)
        mixed(sheet.d, M, sheet.y + 44, row, 44)
        sheet.y += 62
    sheet.y += 10
    lines = [
        "The Ṛṣi spoke of prāṇa, of saṃsāra and the maṇḍala,",
        "of ṝ and ḹ in the old grammar, of Ḷkāra, and of ṁ;",
        "and Kandraman\u0323am, typed with its dot after the n.",
    ]
    regular, cardo = STYLES["regular"]
    for px, lead in ((48, 70), (30, 44)):
        for line in lines:
            for label, chain in (("before: Cardo", [cardo, HOUSE]), ("now: the house font", [HOUSE, cardo])):
                sheet.room(lead)
                sheet.d.text((M, sheet.y + px), label, font=font(CASLON, 20), fill=120, anchor="ls")
                faced(sheet.d, M + 230, sheet.y + px, line, px, regular, chain)
                sheet.y += lead
            sheet.y += 14
        sheet.y += 30
    sheet.note(
        "Bold and italic words, as you ruled on 12 December 2026: the house font has one style, upright "
        "and regular, so in a bold or italic word the letter comes from Cardo, which has the weight and "
        "the slant, as it did before. The house font is used in regular text only. A letter typed with "
        "its dot after it (the last line) still comes from the house font, since Cardo's separate dot "
        "cannot be set over the letter in the PDF. The Glossary prints its one such letter in a bold headword."
    )
    for style, label, words in (
        ("bold", "bold: Cardo", "Kandramaṇam (Sk.). A made-up headword."),
        ("italic", "italic: Cardo", "saṃsāra and the maṇḍala, in italic"),
        ("bold", "typed, in bold", "Kandraman\u0323am, typed with its dot"),
    ):
        face, cardo = STYLES[style]
        sheet.room(80)
        sheet.d.text((M, sheet.y + 56), label, font=font(CASLON, 20), fill=120, anchor="ls")
        faced(sheet.d, M + 230, sheet.y + 56, words, 56, face, [cardo, HOUSE], typed=[HOUSE, cardo])
        sheet.y += 80


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    src, out = Path(sys.argv[1]), Path(sys.argv[2])
    sources = json.loads((src / "sources.json").read_text())
    sheet = Sheet(out)
    signs(sheet, src, sources)
    sheet.new()
    letters(sheet)
    paragraph(sheet)
    sheet.new()
    heads(sheet)
    sheet.new()
    bar_widths(sheet, src)
    russian(sheet)
    sheet.new()
    every_small_cap(sheet)
    sheet.new()
    sanskrit_in_text(sheet)
    sheet.save()
    print(f"wrote {len(sheet.pages)} pages to {out}")


if __name__ == "__main__":
    main()
