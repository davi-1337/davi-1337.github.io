# /// script
# requires-python = ">=3.11"
# dependencies = ["beautifulsoup4==4.15.0", "fonttools==4.69.1", "brotli==1.2.1", "resvg-py==0.5.0"]
# ///
"""Build static share cards from each post. Run with uv run _tools/social.py."""
import argparse
from dataclasses import dataclass
from functools import lru_cache
from html import escape
from pathlib import Path
import re
import textwrap

from bs4 import BeautifulSoup
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.ttLib import TTFont
from resvg_py import svg_to_bytes

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://davi-1337.github.io"
OUTPUT = ROOT / "assets/social"
START, END = "<!-- social:start -->", "<!-- social:end -->"
LIME = "#acec61"
COLORS = {"AI": LIME, "browser": "#81e3cf", "ctf": "#ffcf74", "pwn": "#ffac80", "windows": "#97c6ef",
          "web2": "#c3b2ee", "research": "#ffcf74", "misc": "#ff9dba"}


@dataclass
class Card:
    slug: str
    url: str
    lang: str
    title: str
    lead: str
    description: str
    tag: str
    date: str
    iso: str

    @property
    def image(self):
        return f"{SITE}/assets/social/{self.slug}.png"


def clean(node):
    return " ".join(node.get_text().split())


def read_card(path, source):
    page = BeautifulSoup(source, "html.parser")
    lang = page.html["lang"]
    description = page.find("meta", attrs={"name": "description"})
    summary = description["content"].strip() if description else ""
    if path.name == "index.html":
        pt = lang == "pt-BR"
        return Card("index-ptbr" if pt else "index", SITE + ("/pt/" if pt else "/"), lang,
                    clean(page.select_one("#hello > span")),
                    " ".join(map(clean, page.select(".intro p"))), summary, "blog", "bolabola", "")
    header = page.select_one(".post-header")
    date = header.time
    paragraphs = [clean(p) for p in page.select(".post-content p")
                  if not p.find_parent(["figure", "noscript", "section", "details"])]
    lead = " ".join(p for p in paragraphs if p and not p.startswith("Translated using AI,"))
    if not lead:
        raise ValueError(f"{path.name} needs a lead paragraph")
    return Card(path.stem, SITE + "/" + path.relative_to(ROOT).as_posix(), lang, clean(header.h1),
                lead, summary, header.select_one(".tag")["data-tag"], clean(date), date["datetime"])


def excerpt(text, limit):
    # End on a complete sentence where possible. Never cut a word in half.
    if len(text) <= limit:
        return text
    part = textwrap.shorten(text, width=limit, placeholder=" [...]").removesuffix(" [...]")
    stops = list(re.finditer(r'[.!?][”"]?(?=\s|$)', part))
    if stops and stops[-1].end() >= limit * .42:
        part = part[:stops[-1].end()]
    if part.count("(") > part.count(")") and part.rfind("(") >= limit * .5:
        part = part[:part.rfind("(")]
    return part.rstrip(" ,:;(") + " [...]"


def preview_lines(lead, rows):
    # Balance the monospace lines so the omission mark never sits on a line by itself.
    text = excerpt(lead, 40 * rows)
    while len(lines := textwrap.wrap(text, 40, break_on_hyphens=False)) > rows:
        text = excerpt(lead, len(text) - 1)
    for width in range(39, 20, -1):
        attempt = textwrap.wrap(text, width, break_on_hyphens=False, break_long_words=False)
        if len(attempt) > len(lines):
            break
        if len(attempt[-1]) >= len(lines[-1]):
            lines = attempt
    return text, lines


class Face:
    def __init__(self, name, key, weight=None):
        font = TTFont(ROOT / "assets/fonts" / (name + ".woff2"))
        self.cmap, self.units = font.getBestCmap(), font["head"].unitsPerEm
        self.glyphs = font.getGlyphSet(location={"wght": weight} if weight else None)
        self.key = key

    @lru_cache(None)
    def glyph(self, char):
        glyph = self.glyphs[self.cmap[ord(char)]]
        pen = SVGPathPen(self.glyphs, ntos=lambda n: f"{n:g}")
        glyph.draw(pen)
        return glyph.width, pen.getCommands()

    def width(self, value, size):
        return sum(self.glyph(c)[0] for c in value) * size / self.units


PIXEL = Face("pixelify-sans", "p", 650)
TITLE = Face("chakra-petch", "t")
MONO = Face("ibm-plex-mono-latin-400-normal", "m")


def title_lines(title):
    # Balance the heading across two lines, allowing three for long titles.
    words = title.split()
    for count in (1, 2, 3, 4):
        for size in range(76, 49, -2):
            if size * count > 199:
                continue
            lines, line = [], ""
            for word in words:
                more = (line + " " + word).strip()
                if line and TITLE.width(more, size) > 722:
                    lines.append(line)
                    line = word
                else:
                    line = more
            lines.append(line)
            if len(lines) > count or any(TITLE.width(row, size) > 722 for row in lines):
                continue
            for i in range(len(lines) - 1, 0, -1):
                while " " in lines[i-1]:
                    left, word = lines[i-1].rsplit(" ", 1)
                    right = word + " " + lines[i]
                    if TITLE.width(right, size) >= TITLE.width(lines[i-1], size):
                        break
                    lines[i-1:i+1] = [left, right]
            return lines, size
    raise ValueError(f"Heading too long for card: {title}")


def illustration(tag):
    # The same sky as the home page, with a small pixel illustration for each topic.
    orbit = (ROOT / "assets/perfil/orbit.svg").read_text()
    orbit = orbit[orbit.index("<defs>"):orbit.index("</svg>")].replace("use href=", "use xlink:href=")
    art = (ROOT / "_tools/topics.svg").read_text()
    glyphs = dict(re.findall(r'<g id="([^"]+)">(.*?)</g>', art, re.S))
    icon = glyphs.get(tag, glyphs["blog"])
    return f'''<g transform="translate(788 174) scale(1.17)" fill="none">
    {orbit}
    <g transform="translate(108 42) scale(8)" fill="{COLORS.get(tag, LIME)}">{icon}</g>
  </g>'''


def render(card):
    # Reuse glyph outlines so files can be opened offline even without these fonts.
    definitions, elements = {}, []

    def draw(value, x, baseline, face, size, color, align_right=False):
        if align_right:
            x -= face.width(value, size)
        offset, scale = 0, size / face.units
        items = []
        for c in value:
            advance, path = face.glyph(c)
            if path:
                key = face.key + str(ord(c))
                definitions[key] = f'<path id="{key}" d="{path}"/>'
                items.append(f'<use xlink:href="#{key}" x="{offset:g}"/>')
            offset += advance
        elements.append(f'<g aria-label="{escape(value)}" fill="{color}" transform="translate({x:g} {baseline}) scale({scale:.7f} -{scale:.7f})">{"".join(items)}</g>')

    color = COLORS.get(card.tag, LIME)
    draw("davi-1337", 62, 88, PIXEL, 48, LIME)
    draw("#" + card.tag, 1136, 85, MONO, 30, color, True)
    lines, size = title_lines(card.title)
    rows = 2 if len(lines) == 3 else 3
    text, wrapped = preview_lines(card.lead, rows)
    leading = round(size * 1.06)
    top = 312 - (len(lines) * leading + 25 + len(wrapped) * 40) // 2
    for i, line in enumerate(lines):
        draw(line, 62, top + round(.82 * size) + i * leading, TITLE, size, "#f2f5f2")
    for i, line in enumerate(wrapped):
        draw(line, 65, top + len(lines) * leading + 51 + 40 * i, MONO, 29, "#c6cfc9")
    draw("davi-1337.github.io", 64, 571, MONO, 25, "#b5c2bc")
    lang = "PT" if card.lang == "pt-BR" else "EN"
    draw(f"{card.date}  [{lang}]", 1136, 571, MONO, 25, "#b5c2bc", True)

    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630" viewBox="0 0 1200 630" lang="{card.lang}" role="img" aria-labelledby="title desc">
  <title id="title">{escape(card.title)}</title>
  <desc id="desc">{escape(text)}</desc>
  <defs>{"".join(definitions.values())}</defs>
  <rect width="1200" height="630" fill="#0b0d0c"/>
  <path d="M64 516H1136" stroke="#425149" stroke-width="2" stroke-dasharray="2 6"/>
  {illustration(card.tag)}
  {"".join(elements)}
</svg>
'''
    return svg, text


def metadata(card, source, text):
    alt = card.title + ". " + text
    description = card.description or excerpt(card.lead, 185)
    fields = {
        "og:type": "article" if card.iso else "website",
        "og:site_name": "davi-1337", "og:title": card.title, "og:description": description,
        "og:url": card.url, "og:locale": "pt_BR" if card.lang == "pt-BR" else "en_US",
        "og:image": card.image, "og:image:width": "1200", "og:image:height": "630",
        "og:image:type": "image/png", "og:image:alt": alt,
        "twitter:card": "summary_large_image", "twitter:site": "@davi1337_",
        "twitter:title": card.title, "twitter:description": description,
        "twitter:image": card.image, "twitter:image:alt": alt,
    }
    if card.iso:
        fields["article:published_time"] = card.iso
        fields["article:tag"] = card.tag
    lines = [START, f'<link rel="canonical" href="{card.url}">']
    for key, value in fields.items():
        attr = "name" if key.startswith("twitter:") else "property"
        lines.append(f'<meta {attr}="{key}" content="{escape(value)}">')
    lines.append(END)
    block = "\n  ".join(lines)
    if START in source:
        return source[:source.index(START)] + block + source[source.index(END) + len(END):]
    return source.replace("</head>", "  " + block + "\n</head>", 1)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Report stale files without writing")
    args = parser.parse_args()
    paths = sorted((ROOT / "posts").glob("*.html")) + [ROOT/"index.html", ROOT/"pt/index.html"]
    changes = {}
    for path in paths:
        source = path.read_text(encoding="utf-8")
        card = read_card(path, source)
        svg, text = render(card)
        svg_path = OUTPUT / (card.slug + ".svg")
        if svg_path in changes:
            raise ValueError(f"Duplicate card name: {card.slug}")
        changes[svg_path] = svg.encode()
        changes[svg_path.with_suffix(".png")] = svg_to_bytes(svg_string=svg, skip_system_fonts=True)
        changes[path] = metadata(card, source, text).encode()

    stale = [p for p, data in changes.items() if not p.exists() or p.read_bytes() != data]
    if args.check and stale:
        raise SystemExit("Stale files: " + ", ".join(str(p.relative_to(ROOT)) for p in stale))
    for path in stale:
        path.parent.mkdir(exist_ok=True)
        path.write_bytes(changes[path])
    print(f"{len(paths)} cards, {len(stale)} files updated")


if __name__ == "__main__":
    main()
