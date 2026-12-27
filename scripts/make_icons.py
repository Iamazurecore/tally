"""Draws every icon and iOS splash screen from one mark. Run: python3 scripts/make_icons.py"""
from pathlib import Path
import re
import cairocffi as cairo

ROOT = Path(__file__).resolve().parent.parent
PUB = ROOT / 'public'
BG = (0x0f / 255, 0x0f / 255, 0x10 / 255)
STROKES = ['#eac6dc', '#cddbc9', '#e9e7a4', '#bcc5f0']
rgb = lambda h: tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))

def mark(ctx, cx, cy, s, mono=None):
    """Five-bar gate: four strokes and a slash, centred on (cx, cy), s units tall."""
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    w, gap = s * 0.135, s * 0.27
    ctx.set_line_width(w)
    for i, c in enumerate(STROKES):
        x = cx + (i - 1.5) * gap
        ctx.set_source_rgb(*(mono or rgb(c)))
        ctx.move_to(x, cy - s / 2 + w / 2); ctx.line_to(x, cy + s / 2 - w / 2); ctx.stroke()
    a = (cx - gap * 2.15, cy + s * 0.27); b = (cx + gap * 2.15, cy - s * 0.27)
    if mono is None:
        ctx.set_source_rgb(*BG); ctx.set_line_width(w * 1.9); ctx.move_to(*a); ctx.line_to(*b); ctx.stroke()
    ctx.set_source_rgb(*(mono or (0.957, 0.957, 0.945))); ctx.set_line_width(w); ctx.move_to(*a); ctx.line_to(*b); ctx.stroke()

def image(path, w, h, s, bg=True, mono=None, radius=0):
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32 if (not bg or radius) else cairo.FORMAT_RGB24, w, h)
    ctx = cairo.Context(surf)
    if bg:
        ctx.set_source_rgb(*BG)
        if radius:
            r = radius
            for x, y, a in ((w - r, r, -90), (w - r, h - r, 0), (r, h - r, 90), (r, r, 180)):
                ctx.arc(x, y, r, a * 3.14159265 / 180, (a + 90) * 3.14159265 / 180)
            ctx.close_path(); ctx.fill()
        else:
            ctx.paint()
    mark(ctx, w / 2, h / 2, s, mono)
    path.parent.mkdir(parents=True, exist_ok=True)
    surf.write_to_png(str(path))

image(PUB / 'icons/icon-192.png', 192, 192, 92, radius=43)
image(PUB / 'icons/icon-512.png', 512, 512, 246, radius=115)
image(PUB / 'icons/maskable-512.png', 512, 512, 205)
image(PUB / 'icons/apple-touch-icon.png', 180, 180, 84)
image(PUB / 'icons/badge-96.png', 96, 96, 72, bg=False, mono=(1, 1, 1))

g, w = 27, 13.5
bars = ''.join(f'<path d="M{50 + (i - 1.5) * 12.5:.2f} 30V70" stroke="{c}"/>' for i, c in enumerate(STROKES))
(PUB / 'favicon.svg').write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="23" fill="#0f0f10"/><g fill="none" stroke-linecap="round" stroke-width="6.5">{bars}<path d="M23 63 77 37" stroke="#0f0f10" stroke-width="12"/><path d="M23 63 77 37" stroke="#f4f4f1"/></g></svg>\n')

# CSS width, CSS height, pixel ratio. iOS shows a splash only when the size matches exactly.
SIZES = [(440, 956, 3), (430, 932, 3), (420, 912, 3), (402, 874, 3), (393, 852, 3), (390, 844, 3), (428, 926, 3), (375, 812, 3), (414, 896, 3), (414, 896, 2), (375, 667, 2),
         (744, 1133, 2), (768, 1024, 2), (810, 1080, 2), (820, 1180, 2), (834, 1194, 2), (834, 1210, 2), (1024, 1366, 2), (1032, 1376, 2)]
tags = []
for cw, ch, r in SIZES:
    name = f'splash/{cw * r}x{ch * r}.png'
    image(PUB / name, cw * r, ch * r, 84 * r)
    tags.append(f'    <link rel="apple-touch-startup-image" href="./{name}" media="(device-width: {cw}px) and (device-height: {ch}px) and (-webkit-device-pixel-ratio: {r}) and (orientation: portrait)" />')
html = (ROOT / 'index.html').read_text()
html = re.sub(r'    <!-- splash -->\n(?:    <link rel="apple-touch-startup-image".*\n)*', '    <!-- splash -->\n' + '\n'.join(tags) + '\n', html)
(ROOT / 'index.html').write_text(html)
