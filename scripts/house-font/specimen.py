"""The specimen sheet of the house font, for the owner to approve.

    python3 scripts/house-font/specimen.py <sources-folder> <out-folder>

<sources-folder> holds sources.json and the crops it names (crops/<name>.png):
for each sign, the crop of the page it was drawn from, the book, the leaf,
how it was made and whether it was compared with its page. Those crops come
from the books, so the folder lives on the shelf (imprint/house-font/) or in a
scratch folder, never in this repository; so does the sheet this writes:
specimen-<n>.png pages and specimen.pdf.
"""

import json
import sys
from pathlib import Path

from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[2]
HOUSE = ROOT / "public/fonts/libri-vetus-house/LibriVetusHouse-Regular.ttf"
CASLON = ROOT / "node_modules/@expo-google-fonts/libre-caslon-text/400Regular/LibreCaslonText_400Regular.ttf"
GARAMOND = ROOT / "node_modules/@expo-google-fonts/eb-garamond/400Regular/EBGaramond_400Regular.ttf"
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
            sheet.d.text((M + 20, y + 85), "page not reached", font=font(CASLON, 28), fill=120, anchor="ls")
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
    sheet.save()
    print(f"wrote {len(sheet.pages)} pages to {out}")


if __name__ == "__main__":
    main()
