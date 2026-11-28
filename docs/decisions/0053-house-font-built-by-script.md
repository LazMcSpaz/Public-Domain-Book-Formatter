# 0053: The house font is built by a script, with fontTools

Status: decided · Date: 2026-11-28

## Decision

The Libri Vetus house font is built by a Python script in `scripts/house-font/`, from outlines kept in that folder, with the `fonttools` Python library. Scan crops are turned into outlines with `opencv-python`, `numpy`, `Pillow` and, if the builder needs it, `potracer`. The finished font file is kept in `public/fonts/libri-vetus-house/` with its licence and a README, as Junicode is (decision 0042). The app gains no new package: it loads the finished file like any other face.

The font is released under the SIL Open Font License. Letters that cannot be traced from a page (small capitals, raised letters, Russian letters, and the capitals, figures and punctuation a small-capitals line needs) are built from Libre Caslon Text's outlines, which that font's own Open Font License allows. The house font keeps Libre Caslon Text's copyright notice beside its own and does not use the name "Libre Caslon".

## Why (plain English)

No font we carry draws these signs, so they print as empty boxes, and the house face has no small capitals of its own. A font drawn by hand in a font editor could not be rebuilt or added to by a chat session. A script and a folder of outlines can: the next sign is one more outline and one more run.

## What we gave up

A type designer's hand. Small capitals and Russian letters built by rule from another font's outlines are sound but not as fine as drawn ones. The owner approves a specimen sheet before any book uses them.

## Rule for agents

Change the font only by changing the outlines or the script and building again; never edit the font file by hand. Keep the font file, the licence and the README together. Take outlines only from our own drawings, from tracings of public-domain pages, or from Libre Caslon Text. Scan crops and the sheet that compares each sign with its page live on the shelf (`imprint/house-font/`), not here. The Python libraries named above are for this script only.

## Source

docs/briefs/house-font.md; docs/specs/house-font.md; the owner's rulings of 28 November 2026 (small capitals in; build it).
