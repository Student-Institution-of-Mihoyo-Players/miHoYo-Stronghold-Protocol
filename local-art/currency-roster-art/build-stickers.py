"""Cut one sticker per roster placeholder into the texture of its board model.

Usage: python3 local-art/currency-roster-art/build-stickers.py <hsr_stickers dir> [output dir]
Loose symbols around the character are removed: only the largest connected shape stays, plus the parts listed in
KEEP. Run build-spine.mjs afterwards.
"""

import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "plugins/currency-roster-test/assets/spine"

STICKERS = {
    "002": "04_Clara_01",
    "004": "11_Xueyi_01",
    "005": "15_Jade_04",
    "007": "23_Phainon_02",
    "008": "26_Ashveil_04",
    "009": "29_Aeon_★_Aha_01",
    "010": "07_Pom-Pom_13",
    "011": "06_Serval_01",
    "013": "10_Hanya_03",
    "014": "10_Huohuo_01",
    "015": "13_Acheron_01",
    "016": "21_Tribbie_01",
    "018": "24_Cyrene_04",
    "019": "27_Mortenax_Blade_01",
    "020": "28_Himeko_•_Nova_01",
    "021": "28_Aventurine_•_Waveflair_02",
    "023": "04_Luocha_01",
    "024": "08_Fu_Xuan_02",
    "025": "09_Jingliu_03",
    "026": "16_Jiaoqiu_03",
    "028": "18_Rappa_02",
    "029": "25_The_Dahlia_04",
    "036": "03_Bailu_02",
    "037": "16_Yunli_04",
    "039": "14_Robin_02",
    "042": "20_The_Herta_01",
    "045": "27_Evanescia_02",
    "046": "28_Robin_•_Summeretto_03",
    "048": "09_Topaz_and_Numby_01",
    "049": "17_Jing_Yuan_01",
    "051": "17_Lingsha_04",
    "053": "19_Fugue_04",
    "055": "14_Boothill_04",
    "057": "23_Cerydra_03",
    "060": "29_Pearl_03",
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
    result = Image.fromarray(pixels)
    left, top, right, bottom = result.getbbox()
    canvas = Image.new("RGBA", (right - left + 4, bottom - top + 4))
    canvas.paste(result.crop((left, top, right, bottom)), (2, 2))
    canvas.thumbnail((512, 512), Image.Resampling.LANCZOS)
    return canvas


def main(source, out):
    for char, name in STICKERS.items():
        folder = out / char
        folder.mkdir(parents=True, exist_ok=True)
        clean(Image.open(source / f"Sticker_PPG_{name}.png"), KEEP.get(char, [])).save(folder / f"{char}.png")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]) if len(sys.argv) > 2 else OUT)
