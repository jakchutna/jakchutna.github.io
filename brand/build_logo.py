"""Sestaví SVG loga JakChutná do public/brand/ a public/favicon.svg.

Symbol je kreslený ručně (bublina = recenze, miska = úsměv, pára = oči).
Nápis se převádí z písma Gabarito (OFL) na křivky, takže nezávisí na fontu.

Použití: pip install fonttools brotli && python3 brand/build_logo.py
"""
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / "node_modules/@fontsource-variable/gabarito/files/gabarito-latin-wght-normal.woff2"
OUT = ROOT / "public/brand"
TOMATO, CREAM, INK = "#C8331A", "#FFFDF6", "#173B2C"


def symbol(bubble: str, inside: str) -> str:
    return f"""<path fill="{bubble}" d="M32 3a28 28 0 1 1-10.6 53.9L8.9 60.8a2.6 2.6 0 0 1-3.3-3.2l3.2-11.2A28 28 0 0 1 32 3Z"/>
  <path fill="{inside}" d="M14.5 32h35a2.5 2.5 0 0 1 2.5 2.7 20 20 0 0 1-40 0 2.5 2.5 0 0 1 2.5-2.7Z"/>
  <path fill="none" stroke="{inside}" stroke-width="4.6" stroke-linecap="round" d="M24.5 14.5c-2.6 3.2 2.6 6.3 0 9.5M39.5 14.5c-2.6 3.2 2.6 6.3 0 9.5"/>"""


def svg(width: float, height: float, body: str, title: str = "JakChutná") -> str:
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width:g} {height:g}" role="img">\n'
            f"  <title>{title}</title>\n  {body}\n</svg>\n")


def wordmark(text: str, x: float, baseline: float, size: float) -> tuple[str, str, float]:
    """Vrátí (křivky písmen, křivky čárky nad á, pravý okraj)."""
    font = instantiateVariableFont(TTFont(FONT), {"wght": 800})
    glyphs, cmap = font.getGlyphSet(), font.getBestCmap()
    scale = size / font["head"].unitsPerEm
    x_height = font["OS/2"].sxHeight
    letters, accent = SVGPathPen(None, lambda v: f"{v:.2f}"), SVGPathPen(None, lambda v: f"{v:.2f}")
    for char in text:
        glyph = glyphs[cmap[ord(char)]]
        recording = DecomposingRecordingPen(glyphs)
        glyph.draw(recording)
        contour = []
        for command in recording.value:
            contour.append(command)
            if command[0] not in ("closePath", "endPath"):
                continue
            bounds = BoundsPen(None)
            for name, args in contour:
                getattr(bounds, name)(*args)
            is_accent = char == "á" and bounds.bounds[1] > x_height
            pen = TransformPen(accent if is_accent else letters, (scale, 0, 0, -scale, x, baseline))
            for name, args in contour:
                getattr(pen, name)(*args)
            contour = []
        x += glyph.width * scale
    return letters.getCommands(), accent.getCommands(), x


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    icon = svg(64, 64, symbol(TOMATO, CREAM))
    (OUT / "jakchutna-ikona.svg").write_text(icon, encoding="utf-8")
    (ROOT / "public/favicon.svg").write_text(icon, encoding="utf-8")
    (OUT / "jakchutna-ikona-mono.svg").write_text(svg(64, 64, symbol(INK, "#FFFFFF")), encoding="utf-8")
    avatar = f'<path fill="{TOMATO}" d="M0 0h96v96H0z"/>\n  <g transform="translate(16 16)">{symbol(CREAM, TOMATO)}</g>'
    (OUT / "jakchutna-avatar.svg").write_text(svg(96, 96, avatar), encoding="utf-8")
    for name, ink, bubble, inside, accent_color in (
        ("jakchutna-logo.svg", INK, TOMATO, CREAM, TOMATO),
        ("jakchutna-logo-svetle.svg", CREAM, CREAM, INK, "#F5B82E"),
    ):
        letters, accent, right = wordmark("JakChutná", 74, 46.5, 46)
        body = (f'{symbol(bubble, inside)}\n  <path fill="{ink}" d="{letters}"/>'
                f'\n  <path fill="{accent_color}" d="{accent}"/>')
        (OUT / name).write_text(svg(round(right + 2), 64, body), encoding="utf-8")


if __name__ == "__main__":
    main()
