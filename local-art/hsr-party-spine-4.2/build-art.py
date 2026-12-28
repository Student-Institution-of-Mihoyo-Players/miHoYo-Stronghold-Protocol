"""Crop the collected character art into the four plugin slots.

Usage: python3 local-art/hsr-party-spine-4.2/build-art.py <resources dir>
avatar: cw_char_thumbnail, portrait: hsr_avatar, illust: hsr_splash_art, skill: hsr_skill_icons
"""

import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]

# slug: Chinese name, avatar file ID, splash name, skill icon (the one the design archive uses),
#       portrait left edge on 376x512, illustration box (left, top, width) on the 2048 canvas
CHARS = {
    "sparxie": ("火花", "1501", "Sparxie", "Ultra", 61, (695, 640, 768)),
    "sparkle": ("花火", "1306", "Sparkle", "BP", 70, (622, 439, 841)),
    "kafka": ("卡芙卡", "1005", "Kafka", "BP", 72, (713, 402, 640)),
    "firefly": ("流萤", "1310", "Firefly", "Ultra", 60, (596, 695, 695)),
    "blade": ("刃", "1205", "Blade", "Ultra", 57, (567, 29, 878)),
    "aventurine": ("砂金", "1304", "Aventurine", "BP", 48, (786, 439, 768)),
    "yao-guang": ("爻光", "1502", "Yao_Guang", "Ultra", 58, (560, 457, 768)),
    "silver-wolf-lv999": ("银狼LV.999", "1506", "Silver_Wolf_LV.999", "Ultra", 80, (640, 548, 768)),
}


def fit(image, box, size):
    """Resize in premultiplied alpha, so transparent pixels leave no fringe."""
    crop = image.convert("RGBA").crop(box).convert("RGBa")
    return crop.resize(size, Image.Resampling.LANCZOS).convert("RGBA")


def one(folder, pattern):
    found = sorted(folder.glob(pattern))
    assert len(found) == 1, f"{folder}/{pattern}: {found}"
    return found[0]


def main(source):
    for slug, (name, char, splash, icon, left, (x, y, w)) in CHARS.items():
        out = ROOT / "plugins" / f"hsr-{slug}" / "assets/art" / slug
        out.mkdir(parents=True, exist_ok=True)

        thumb = Image.open(one(source / "cw_char_thumbnail", f"*px-{name}.png"))
        fit(thumb, (0, 0, *thumb.size), (256, 256)).save(out / "avatar.png")

        half = Image.open(source / "hsr_avatar" / f"{char}_{name}.png")
        assert half.size == (376, 512)
        fit(half, (left, 0, left + 256, 512), (360, 720)).save(out / "portrait.png")

        full = Image.open(source / "hsr_splash_art" / f"Character_{splash}_Splash_Art.png")
        assert full.size == (2048, 2048)
        fit(full, (x, y, x + w, y + round(w * 12 / 7)), (700, 1200)).save(out / "illust.png")

        skill = one(source / "hsr_skill_icons", f"{char}_*/SkillIcon_{char}_{icon}.png")
        (out / "skill.png").write_bytes(skill.read_bytes())
        print(slug, "ok")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
