"""Pack the pictures of one standing placeholder into a texture and its atlas. Called by build-stand.mjs.

Usage: python3 pack-stand.py <source character dir> <regions.json> <output path without extension>
"""

import json
import sys
from math import ceil
from pathlib import Path

from PIL import Image, ImageDraw

DENSITY = 0.36  # texture pixels per source unit, at most: the source pictures are 0.2 or 1
OVER = 4  # supersampling of painted shapes and cut lines
GAP = 2


def smooth(points, steps=12):
    """Closed Catmull-Rom curve through the points."""
    out = []
    n = len(points)
    for i in range(n):
        p0, p1, p2, p3 = (points[(i + k - 1) % n] for k in range(4))
        for s in range(steps):
            t = s / steps
            out.append(
                tuple(
                    0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3)
                    for a, b, c, d in zip(p0, p1, p2, p3)
                )
            )
    return out


def paint(region):
    left, bottom, right, top = region["box"]
    k = DENSITY * OVER
    canvas = Image.new("RGBA", (round((right - left) * k), round((top - bottom) * k)))
    points = region["paint"] if region.get("smooth") is False else smooth(region["paint"])
    points = [((x - left) * k, (top - y) * k) for x, y in points]
    draw = ImageDraw.Draw(canvas)
    draw.polygon(points, fill=region["fill"])
    if region.get("stroke"):
        draw.line([*points, *points[:2]], fill=region["stroke"], width=round((region.get("line") or 10) * k), joint="curve")
    return canvas.resize((canvas.width // OVER, canvas.height // OVER), Image.Resampling.LANCZOS)


def mask(size, polygons):
    big = Image.new("L", (size[0] * OVER, size[1] * OVER))
    draw = ImageDraw.Draw(big)
    for polygon in polygons:
        draw.polygon([(x * big.width, y * big.height) for x, y in polygon], fill=255)
    return big.resize(size, Image.Resampling.LANCZOS)


def picture(folder, region):
    if region.get("paint"):
        return paint(region)
    image = Image.open(folder / f"{region['file']}.png").convert("RGBA")
    k = min(1, DENSITY * region["size"][0] / image.width)
    if k < 1:
        size = (max(1, round(image.width * k)), max(1, round(image.height * k)))
        # Resize with premultiplied alpha, so clear pixels do not darken or lighten the edge.
        image = image.convert("RGBa").resize(size, Image.Resampling.LANCZOS).convert("RGBA")
    alpha = image.getchannel("A")
    black = Image.new("L", image.size)
    if region.get("outline"):
        uvs, triangles = region["outline"]["uvs"], region["outline"]["triangles"]
        faces = [[uvs[2 * i : 2 * i + 2] for i in triangles[t : t + 3]] for t in range(0, len(triangles), 3)]
        alpha = Image.composite(alpha, black, mask(image.size, faces))
    if region.get("clip"):
        alpha = Image.composite(alpha, black, mask(image.size, [region["clip"]]))
    if region.get("erase"):
        alpha = Image.composite(black, alpha, mask(image.size, region["erase"]))
    if region.get("tint"):
        channels = [c.point(lambda v, f=f: min(255, round(v * f))) for c, f in zip(image.split()[:3], region["tint"])]
        image = Image.merge("RGBA", [*channels, alpha])
    image.putalpha(alpha)
    return image


def pack(items, width):
    """Shelves of falling height. Returns the positions and the used height."""
    x = y = shelf = 0
    spots = {}
    for name, w, h in sorted(items, key=lambda i: (-i[2], i[0])):
        if x + w > width:
            x, y, shelf = 0, y + shelf + GAP, 0
        spots[name] = (x, y)
        x += w + GAP
        shelf = max(shelf, h)
    return spots, y + shelf


def main(folder, regions, out):
    pictures = {}
    for region in regions:
        image = picture(folder, region)
        if region.get("covers"):
            left, top, right, bottom = region["covers"]
            box = (int(left * image.width), int(top * image.height), ceil(right * image.width), ceil(bottom * image.height))
        else:
            box = image.getchannel("A").getbbox() or (0, 0, 1, 1)
        box = (max(0, box[0] - 1), max(0, box[1] - 1), min(image.width, box[2] + 1), min(image.height, box[3] + 1))
        pictures[region["name"]] = (image.crop(box), box, image.size)
    items = [(name, image.width, image.height) for name, (image, _, _) in pictures.items()]
    widest = max(w for _, w, _ in items)
    options = [(w, *pack(items, w)) for w in range(max(widest, 256), 2049, 32)]
    width, spots, height = min(options, key=lambda o: max(o[0], o[2]) * 4096 + o[0] * o[2] / 4096)
    page = Image.new("RGBA", (width, height))
    atlas = [f"{out.name}.png", f"size:{width},{height}", "filter:Linear,Linear"]
    for name, (image, box, size) in pictures.items():
        page.paste(image, spots[name])
        x, y = spots[name]
        atlas += [
            name,
            f"bounds:{x},{y},{image.width},{image.height}",
            f"offsets:{box[0]},{size[1] - box[3]},{size[0]},{size[1]}",
        ]
    page.save(out.with_suffix(".png"), optimize=True)
    out.with_suffix(".atlas").write_text("\n".join(atlas) + "\n", encoding="utf8", newline="\n")


if __name__ == "__main__":
    main(Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text(encoding="utf8")), Path(sys.argv[3]))
