"""Pack two stickers per roster placeholder, resting and skill, into the texture of its board model.

Usage: python3 local-art/currency-roster-art/build-stickers.py <hsr_stickers dir> [output dir]
Loose symbols around the resting character are removed: only the largest connected shape stays, plus the parts listed
in KEEP. The skill sticker keeps all its symbols. Writes the PNG and its atlas. Run build-spine.mjs afterwards.
"""

import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "plugins/currency-roster-test/assets/spine"

# Roster id: (resting sticker, sticker shown while the skill clip plays).
STICKERS = {
    "002": ("04_Clara_01", "02_Clara_01"),
    "004": ("11_Xueyi_01", "11_Xueyi_03"),
    "005": ("15_Jade_04", "15_Jade_03"),
    "007": ("23_Phainon_02", "23_Phainon_05"),
    "008": ("26_Ashveil_04", "26_Ashveil_01"),
    "009": ("29_Aeon_★_Aha_01", "29_Aeon_★_Aha_04"),
    "010": ("07_Pom-Pom_13", "15_Pom-Pom_01"),
    "011": ("06_Serval_01", "02_Serval_01"),
    "013": ("10_Hanya_02", "10_Hanya_03"),
    "014": ("10_Huohuo_03", "10_Huohuo_01"),
    "015": ("13_Acheron_03", "13_Acheron_01"),
    "016": ("21_Tribbie_01", "21_Tribbie_02"),
    "018": ("24_Cyrene_02", "24_Cyrene_04"),
    "019": ("27_Mortenax_Blade_02", "27_Mortenax_Blade_01"),
    "020": ("28_Himeko_•_Nova_02", "28_Himeko_•_Nova_01"),
    "021": ("28_Aventurine_•_Waveflair_02", "28_Aventurine_•_Waveflair_01"),
    "023": ("04_Luocha_01", "04_Luocha_02"),
    "024": ("08_Fu_Xuan_02", "08_Fu_Xuan_01"),
    "025": ("09_Jingliu_01", "09_Jingliu_04"),
    "026": ("16_Jiaoqiu_04", "16_Jiaoqiu_03"),
    "028": ("18_Rappa_02", "18_Rappa_03"),
    "029": ("25_The_Dahlia_04", "25_The_Dahlia_01"),
    "036": ("03_Bailu_02", "16_Bailu_01"),
    "037": ("16_Yunli_01", "16_Yunli_04"),
    "039": ("14_Robin_02", "14_Robin_01"),
    "042": ("20_The_Herta_04", "20_The_Herta_01"),
    "045": ("27_Evanescia_01", "27_Evanescia_02"),
    "046": ("28_Robin_•_Summeretto_03", "28_Robin_•_Summeretto_04"),
    "048": ("09_Topaz_and_Numby_01", "09_Topaz_and_Numby_04"),
    "049": ("04_Jing_Yuan_03", "17_Jing_Yuan_01"),
    "051": ("17_Lingsha_04", "17_Lingsha_03"),
    "053": ("19_Fugue_02", "19_Fugue_04"),
    "055": ("14_Boothill_04", "14_Boothill_02"),
    "057": ("23_Cerydra_02", "23_Cerydra_03"),
    "060": ("29_Pearl_03", "29_Pearl_02"),
}
# Detached parts that belong to the character: boxes (left, top, right, bottom) as fractions of the sticker.
KEEP = {"039": [(0.4, 0.0, 0.8, 0.25)], "046": [(0.3, 0.0, 0.75, 0.25)]}


def clean(image, boxes):
    pixels = np.array(image.convert("RGBA"))
    solid = (pixels[..., 3] > 60).astype(np.uint8)
    count, labels, stats, centers = cv2.connectedComponentsWithStats(solid, connectivity=8)
    keep = {1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))}
    h, w = solid.shape
    for left, top, right, bottom in boxes:
        for i in range(1, count):
            x, y = centers[i]
            if left * w <= x <= right * w and top * h <= y <= bottom * h:
                keep.add(i)
    mask = cv2.dilate(np.isin(labels, list(keep)).astype(np.uint8), np.ones((5, 5), np.uint8))
    pixels[mask == 0] = 0
    return Image.fromarray(pixels)


def trim(image):
    """Crop to the picture with a clear border of two pixels."""
    left, top, right, bottom = image.getbbox()
    canvas = Image.new("RGBA", (right - left + 4, bottom - top + 4))
    canvas.paste(image.crop((left, top, right, bottom)), (2, 2))
    return canvas


def main(source, out):
    for char, names in STICKERS.items():
        folder = out / char
        folder.mkdir(parents=True, exist_ok=True)
        rest, skill = (Image.open(source / f"Sticker_PPG_{name}.png").convert("RGBA") for name in names)
        # One source scale for both, so the character does not change size with the picture.
        skill = skill.resize((round(skill.width * rest.width / skill.width), round(skill.height * rest.width / skill.width)))
        pair = [trim(clean(rest, KEEP.get(char, []))), trim(skill)]
        k = min(1, 512 / max(max(p.size) for p in pair))
        pair = [p.resize((round(p.width * k), round(p.height * k)), Image.Resampling.LANCZOS) for p in pair]
        page = Image.new("RGBA", (pair[0].width + pair[1].width, max(p.height for p in pair)))
        atlas = [f"{char}.png", f"size:{page.width},{page.height}", "filter:Linear,Linear"]
        x = 0
        for region, picture in zip((char, f"{char}_skill"), pair):
            page.paste(picture, (x, 0))
            atlas += [region, f"bounds:{x},0,{picture.width},{picture.height}"]
            x += picture.width
        page.save(folder / f"{char}.png")
        (folder / f"{char}.atlas").write_text("\n".join(atlas) + "\n", encoding="utf8", newline="\n")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]) if len(sys.argv) > 2 else OUT)
