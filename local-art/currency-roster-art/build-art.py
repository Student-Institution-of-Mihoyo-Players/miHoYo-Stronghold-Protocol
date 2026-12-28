"""Crop the collected character art for the roster test placeholders.

Usage: python3 local-art/currency-roster-art/build-art.py <resources dir>
avatar: cw_char_thumbnail, portrait: hsr_avatar, illust: hsr_splash_art
King Pom-Pom has no portrait or splash art, so both use a Pom-Pom sticker.
"""

import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "plugins/currency-roster-test/assets/art"
STICKER = "Sticker_PPG_07_Pom-Pom_13.png"

# roster ID: Chinese file name, avatar file ID, splash name, portrait left edge on 376x512,
#            illustration (face x, face y, crop height, face height in the crop) on the 2048 canvas
CHARS = {
    "002": ("克拉拉", "1107", "Clara", 60, (860, 625, 1150, 0.22)),
    "004": ("雪衣", "1214", "Xueyi", 66, (990, 485, 1450, 0.2)),
    "005": ("翡翠", "1314", "Jade", 66, (1000, 550, 1350, 0.25)),
    "007": ("白厄", "1408", "Phainon", 60, (940, 650, 1450, 0.2)),
    "008": ("不死途", "1504", "Ashveil", 40, (1060, 650, 1350, 0.2)),
    "009": ("星神★阿哈", "1511", "Aeon_★_Aha", 40, (800, 810, 1250, 0.3)),
    "011": ("希露瓦", "1103", "Serval", 60, (1075, 825, 1250, 0.22)),
    "013": ("寒鸦", "1215", "Hanya", 56, (1040, 700, 1200, 0.25)),
    "014": ("藿藿", "1217", "Huohuo", 60, (940, 740, 1150, 0.25)),
    "015": ("黄泉", "1308", "Acheron", 56, (1025, 475, 1450, 0.2)),
    "016": ("缇宝", "1403", "Tribbie", 60, (825, 850, 1000, 0.3)),
    "018": ("昔涟", "1415", "Cyrene", 60, (1050, 1100, 1300, 0.45)),
    "019": ("千冶•刃", "1507", "Mortenax_Blade", 50, (980, 700, 1350, 0.25)),
    "020": ("姬子•启行", "1510", "Himeko_•_Nova", 60, (900, 740, 1150, 0.25)),
    "021": ("砂金•戏浪", "1513", "Aventurine_•_Waveflair", 60, (1025, 750, 1350, 0.25)),
    "023": ("罗刹", "1203", "Luocha", 56, (1030, 610, 1150, 0.25)),
    "024": ("符玄", "1208", "Fu_Xuan", 56, (950, 675, 1250, 0.25)),
    "025": ("镜流", "1212", "Jingliu", 60, (1025, 475, 1450, 0.2)),
    "026": ("椒丘", "1218", "Jiaoqiu", 50, (925, 675, 1250, 0.25)),
    "028": ("乱破", "1317", "Rappa", 70, (1250, 925, 1450, 0.25)),
    "029": ("大丽花", "1321", "The_Dahlia", 50, (950, 575, 1450, 0.2)),
    "036": ("白露", "1211", "Bailu", 60, (1100, 775, 1150, 0.4)),
    "037": ("云璃", "1221", "Yunli", 56, (1050, 850, 1250, 0.3)),
    "039": ("知更鸟", "1309", "Robin", 60, (1050, 575, 1250, 0.22)),
    "042": ("大黑塔", "1401", "The_Herta", 60, (1025, 850, 1350, 0.3)),
    "045": ("绯英", "1505", "Evanescia", 60, (1080, 725, 1350, 0.25)),
    "046": ("知更鸟•晴歌", "1512", "Robin_•_Summeretto", 60, (1000, 650, 1350, 0.25)),
    "048": ("托帕&账账", "1112", "Topaz_and_Numby", 60, (1200, 500, 1400, 0.2)),
    "049": ("景元", "1204", "Jing_Yuan", 60, (1015, 800, 1250, 0.3)),
    "051": ("灵砂", "1222", "Lingsha", 60, (1000, 825, 1150, 0.25)),
    "053": ("忘归人", "1225", "Fugue", 60, (780, 950, 1300, 0.28)),
    "055": ("波提欧", "1315", "Boothill", 50, (1050, 725, 1600, 0.22)),
    "057": ("刻律德菈", "1412", "Cerydra", 60, (1080, 650, 1350, 0.25)),
    "060": ("真珠", "1503", "Pearl", 60, (1025, 825, 1250, 0.35)),
}


def fit(image, box, size):
    """Resize in premultiplied alpha, so transparent pixels leave no fringe."""
    crop = image.convert("RGBA").crop(box).convert("RGBa")
    return crop.resize(size, Image.Resampling.LANCZOS).convert("RGBA")


def center(image, size, scale):
    """Place the whole image in the middle of a transparent canvas."""
    image = image.convert("RGBA")
    image = image.crop(image.getbbox())
    width = round(size[0] * scale)
    art = fit(image, (0, 0, *image.size), (width, round(width * image.height / image.width)))
    canvas = Image.new("RGBA", size)
    canvas.alpha_composite(art, ((size[0] - art.width) // 2, (size[1] - art.height) // 2))
    return canvas


def thumbnail(source, name, out):
    found = sorted((source / "cw_char_thumbnail").glob(f"*px-{name}.png"))
    assert len(found) == 1, f"{name}: {found}"
    thumb = Image.open(found[0])
    fit(thumb, (0, 0, *thumb.size), (256, 256)).save(out / "avatar.webp", quality=80)


def main(source):
    for char, (name, file_id, splash, left, (fx, fy, height, at)) in CHARS.items():
        out = OUT / char
        out.mkdir(parents=True, exist_ok=True)
        thumbnail(source, name.replace("&", "%26"), out)
        half = Image.open(source / "hsr_avatar" / f"{file_id}_{name}.png")
        width = half.height // 2
        fit(half, (left, 0, left + width, half.height), (360, 720)).save(out / "portrait.webp", quality=80)
        full = Image.open(source / "hsr_splash_art" / f"Character_{splash}_Splash_Art.png")
        width = round(height * 7 / 12)
        x, y = fx - width // 2, max(0, round(fy - height * at))
        fit(full, (x, y, x + width, y + height), (700, 1200)).save(out / "illust.webp", quality=80)

    out = OUT / "010"
    out.mkdir(parents=True, exist_ok=True)
    thumbnail(source, "合金机铠•帕姆王", out)
    sticker = Image.open(source / "hsr_stickers" / STICKER)
    center(sticker, (360, 720), 0.92).save(out / "portrait.webp", quality=80)
    center(sticker, (700, 1200), 0.92).save(out / "illust.webp", quality=80)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
