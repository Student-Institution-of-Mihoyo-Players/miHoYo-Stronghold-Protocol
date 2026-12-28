"""Crop the collected character art into the four picture slots of every HSR character plugin.

Usage: python3 local-art/hsr-media-tools/build-art.py <resources dir> [slug ...]
avatar: cw_char_thumbnail, portrait: hsr_avatar, illust: hsr_splash_art, skill: hsr_skill_icons
The standard is written down in .agents/skills/hsr-character-plugin/references/media-and-assets.md.
Run it after the per-character media scripts: some of them still write older crops to the same files.
"""

import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]

# slug: Chinese name, avatar file ID, splash name (None keeps the current picture),
#       skill icon (the one the design archive uses), portrait left edge on 376x512,
#       illustration box (left, top, width) on the 2048 canvas
CHARS = {
    "sparxie": ("火花", "1501", "Sparxie", "Ultra", 61, (695, 640, 768)),
    "sparkle": ("花火", "1306", "Sparkle", "BP", 70, (622, 439, 841)),
    "kafka": ("卡芙卡", "1005", "Kafka", "BP", 72, (713, 402, 640)),
    "firefly": ("流萤", "1310", "Firefly", "Ultra", 60, (596, 695, 695)),
    "blade": ("刃", "1205", "Blade", "Ultra", 57, (567, 29, 878)),
    "aventurine": ("砂金", "1304", "Aventurine", "BP", 48, (786, 439, 768)),
    "yao-guang": ("爻光", "1502", "Yao_Guang", "Ultra", 58, (560, 457, 768)),
    "silver-wolf-lv999": ("银狼LV.999", "1506", "Silver_Wolf_LV.999", "Ultra", 80, (640, 548, 768)),
    "aglaea": ("阿格莱雅", "1402", "Aglaea", "BP", 82, (861, 84, 758)),
    "anaxa-test": ("那刻夏", "1405", "Anaxa", "BP", 66, (778, 355, 904)),
    "black-swan": ("黑天鹅", "1307", "Black_Swan", "BP", 56, (472, 320, 817)),
    "castorice": ("遐蝶", "1407", "Castorice", "Ultra", 80, (542, 392, 817)),
    "cipher": ("赛飞儿", "1406", "Cipher", "Ultra", 58, (596, 370, 729)),
    "evernight-test": ("长夜月", "1413", "Evernight", "Ultra", 72, (552, 290, 817)),
    "feixiao": ("飞霄", "1220", "Feixiao", "Ultra", 66, (666, 492, 788)),
    "guinaifen": ("桂乃芬", "1210", "Guinaifen", "Ultra", 62, (586, 398, 788)),
    "hyacine": ("风堇", "1409", "Hyacine", "Ultra", 66, (786, 482, 729)),
    "hysilens": ("海瑟音", "1410", "Hysilens", "Ultra", 50, (361, 405, 758)),
    "imbibitor-lunae": ("丹恒•饮月", "1213", "Dan_Heng_•_Imbibitor_Lunae", "Ultra", 54, (677, 258, 846)),
    "march-test": ("三月七", "1001", "March_7th_(Preservation)", "Ultra", 68, (631, 364, 758)),
    "mydei": ("万敌", "1404", "Mydei", "Ultra", 60, (660, 540, 700)),
    "natasha": ("娜塔莎", "1105", "Natasha", "Ultra", 52, (656, 200, 788)),
    "ruan-mei": ("阮•梅", "1303", "Ruan_Mei", "Ultra", 48, (666, 418, 788)),
    "sunday": ("星期日", "1313", "Sunday", "Ultra", 36, (587, 228, 846)),
    "trailblazer": ("开拓者•欢愉", "8009", None, "Elation", 52, None),
    "welt": ("瓦尔特", "1004", "Welt", "Ultra", 60, (526, 305, 788)),
}
# Plugins whose art folder is not assets/art/<slug>.
FOLDERS = {"anaxa-test": "anaxa", "evernight-test": "evernight", "march-test": "march7", "guinaifen": ""}
# Summons that are characters of their own: plugin slug: (folder, Chinese name). Only an avatar.
SUMMONS = {"imbibitor-lunae": ("terrae", "丹恒•腾荒")}
# The Trailblazer thumbnail shows Stelle, the plugin plays Caelus: head box (left, top, width) on his 376x512 picture.
HEADS = {"trailblazer": (42, 40, 200)}


def fit(image, box, size):
    """Resize in premultiplied alpha, so transparent pixels leave no fringe."""
    crop = image.convert("RGBA").crop(box).convert("RGBa")
    return crop.resize(size, Image.Resampling.LANCZOS).convert("RGBA")


def one(folder, pattern):
    found = sorted(folder.glob(pattern))
    assert len(found) == 1, f"{folder}/{pattern}: {found}"
    return found[0]


def avatar(source, name, out):
    thumb = Image.open(one(source / "cw_char_thumbnail", f"*px-{name}.png"))
    out.mkdir(parents=True, exist_ok=True)
    fit(thumb, (0, 0, *thumb.size), (256, 256)).save(out / "avatar.png")


def main(source, only):
    assert set(only) <= set(CHARS), f"unknown slug: {set(only) - set(CHARS)}"
    for slug, (name, char, splash, icon, left, box) in CHARS.items():
        if only and slug not in only:
            continue
        art = ROOT / "plugins" / f"hsr-{slug}" / "assets/art"
        out = art / FOLDERS.get(slug, slug)
        avatar(source, name, out)

        half = Image.open(one(source / "hsr_avatar", f"{char}_*.png"))
        assert half.size == (376, 512)
        fit(half, (left, 0, left + 256, 512), (360, 720)).save(out / "portrait.png")
        if slug in HEADS:
            x, y, w = HEADS[slug]
            fit(half, (x, y, x + w, y + w), (256, 256)).save(out / "avatar.png")

        if splash:
            full = Image.open(source / "hsr_splash_art" / f"Character_{splash}_Splash_Art.png")
            assert full.size == (2048, 2048)
            x, y, w = box
            fit(full, (x, y, x + w, y + round(w * 12 / 7)), (700, 1200)).save(out / "illust.png")

        skill = Image.open(one(source / "hsr_skill_icons", f"{char}_*/SkillIcon_{char}_{icon}.png"))
        if skill.size == (128, 128):
            (out / "skill.png").write_bytes(Path(skill.filename).read_bytes())
        else:
            fit(skill, (0, 0, *skill.size), (128, 128)).save(out / "skill.png")

        if slug in SUMMONS:
            folder, summon = SUMMONS[slug]
            avatar(source, summon, art / folder)
        print(slug, "ok")


if __name__ == "__main__":
    main(Path(sys.argv[1]), sys.argv[2:])
