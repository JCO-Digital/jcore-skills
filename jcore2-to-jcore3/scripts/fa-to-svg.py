#!/usr/bin/env python3
"""Font Awesome glyphs from a JCORE2 site's webfont as SVG files.

JCORE2 sites use Font Awesome (often Pro, J&Co's licence, sometimes a subset
build in the child theme's dist/fontawesome/); JCORE3 has no icon font and uses
SVG files in assets/images/ as CSS masks. This writes the same glyphs, so the
new site keeps the old icons exactly:

    python3 fa-to-svg.py <webfonts/fa-light-300.woff2> <fontawesome.css> <out dir> \\
        chevron-down chevron-right hand-wave taxi ...

Names are Font Awesome icon names (fa-<name>), looked up in the CSS for their
codepoint. Each SVG's viewBox is the glyph's own bounds, so a mask with
`contain` fills its box. Needs fontTools (and brotli for woff2):
`pip install fonttools brotli`, or a JCORE2 theme's bin/.fontawesome-venv.
"""

import os
import re
import sys

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont


def codepoints(css):
    """Map icon names to codepoints from Font Awesome's CSS (v5 and v6 syntax)."""
    found = {}
    for selectors, body in re.findall(r"([^{}]+)\{([^{}]*)\}", css):
        m = re.search(r'(?:--fa|content)\s*:\s*"\\([0-9a-fA-F]+)"', body)
        if not m:
            continue
        for name in re.findall(r"\.fa-([a-z0-9-]+)", selectors):
            found.setdefault(name, int(m.group(1), 16))
    return found


def main():
    if len(sys.argv) < 5:
        print(__doc__)
        sys.exit(2)
    font_path, css_path, out_dir, names = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:]
    font = TTFont(font_path)
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    with open(css_path, encoding="utf-8") as fh:
        cps = codepoints(fh.read())
    os.makedirs(out_dir, exist_ok=True)
    style = os.path.basename(font_path).split("-")[1] if "-" in os.path.basename(font_path) else "font"
    for name in names:
        cp = cps.get(name)
        if cp is None or cp not in cmap:
            print(f"{name}: not in the CSS or not in this font", file=sys.stderr)
            continue
        glyph = glyphs[cmap[cp]]
        bounds = BoundsPen(glyphs)
        glyph.draw(bounds)
        x0, y0, x1, y1 = bounds.bounds
        pen = SVGPathPen(glyphs)
        # Font units are y-up from the baseline: flip, and move the bounds to 0,0.
        glyph.draw(TransformPen(pen, (1, 0, 0, -1, -x0, y1)))
        svg = (
            f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {x1 - x0:.0f} {y1 - y0:.0f}">'
            f"<!-- Font Awesome {name} ({style}) --><path d=\"{pen.getCommands()}\"/></svg>\n"
        )
        with open(os.path.join(out_dir, f"{name}.svg"), "w", encoding="utf-8") as fh:
            fh.write(svg)
        print(f"{name}.svg  {x1 - x0:.0f} x {y1 - y0:.0f}")


if __name__ == "__main__":
    main()
