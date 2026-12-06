"""Build Aglaea's combat rig and original thread effects from the supplied 1402 folder."""
import argparse
import json
import math
import shutil
import struct
import subprocess
import tempfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PLUGIN = ROOT / 'plugins/hsr-aglaea'


def png(path, width, height, pixel):
    def chunk(name, data):
        return struct.pack('>I', len(data)) + name + data + struct.pack('>I', zlib.crc32(name + data))

    rows = bytearray()
    for y in range(height):
        rows.append(0)
        for x in range(width):
            rows.extend(pixel(x, y))
    header = struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', header)
                     + chunk(b'IDAT', zlib.compress(rows, 9)) + chunk(b'IEND', b''))


def blade(x, y):
    # Blade, swept guard, short grip and pommel. The grip faces the wrist.
    offset = abs(y - 10)
    if 13 <= x <= 124 and offset <= (125 - x) / 49 + 0.4:
        return (255, 245, 199, 255) if y <= 10 else (219, 157, 62, 255)
    if abs(x - 14 - offset * 0.47) < 1.5 and offset <= 9:
        return (255, 213, 118, 255)
    if (3 <= x <= 14 and offset < 2) or (x - 3) ** 2 + offset ** 2 <= 7:
        return (168, 115, 54, 255)
    return (0, 0, 0, 0)


def thread(x, y):
    frame, x = divmod(x, 96)
    # A second blade draws down-left across the victim, then the two strands fade.
    t = (87 - x) / 78
    if not 0 <= t <= min(1, (frame + 1) * 0.38):
        return (0, 0, 0, 0)
    taper = math.sin(math.pi * t)
    mid = 22 + 49 * t - 8 * taper
    distance = min(abs(y - mid), abs(y - mid - 4 * taper) + 0.65)
    glow = max(0, 1 - distance / (1 + 4 * taper)) * min(1, (6 - frame) / 3)
    return (255, 245 if distance < 1 else 183, 178 if distance < 1 else 72, round(255 * glow))


def rotation(points):
    return {'rotate': [{'time': t, 'angle': angle} for t, angle in points]}


def build(source):
    dest = PLUGIN / 'assets/spine/aglaea'
    dest.mkdir(parents=True, exist_ok=True)
    fx = PLUGIN / 'fx'
    fx.mkdir(exist_ok=True)
    png(dest / 'rapier.png', 128, 24, blade)
    png(fx / 'garmentmaker.png', 576, 96, thread)
    shutil.copyfile(source / '1402.png', dest / '1402.png')
    atlas = (source / '1402.atlas').read_text().rstrip()
    (dest / '1402.atlas').write_text(atlas + '\n\nrapier.png\nsize:128,24\nfilter:Linear,Linear\n'
                                     'rapier\nbounds:0,0,128,24\n')
    rig = json.loads((source / '1402_3.8/1402.json').read_bytes())
    # The supplied conversion is scaled to 18% and omits its bounds.
    bounds = json.loads((source / '1402.json').read_bytes())['skeleton']
    x, y, width, height = (bounds[k] * 0.18 for k in ('x', 'y', 'width', 'height'))
    rig['bones'][0]['y'] -= y
    rig['skeleton'].update(x=x, y=0, width=width, height=height)
    hand = next(i for i, s in enumerate(rig['slots']) if s['name'] == 'ZC_R_正常右手')
    rig['slots'].insert(hand, {'name': 'rapier', 'bone': '身体8', 'attachment': 'rapier'})
    rig['skins'][0]['attachments']['rapier'] = {'rapier': {
        'width': 112, 'height': 21, 'x': 46, 'y': 47, 'rotation': 56}}
    animations = rig['animations']
    animations['Idle'] = animations.pop('idel')
    animations['Attack'] = {'bones': {
        '身体': rotation([(0, 0), (.07, 5), (.20, -6), (.44, 0)]),
        '身体6': rotation([(0, 0), (.07, -17), (.20, 54), (.44, 0)]),
        '身体7': rotation([(0, 0), (.07, 24), (.20, -12), (.44, 0)]),
    }, 'events': [{'time': .20, 'name': 'OnAttack'}]}
    animations['Skill_1_Loop'] = animations['Attack']
    animations['Skill_1_Begin'] = {'bones': {
        '身体6': rotation([(0, 0), (.16, 42), (.33, 64), (.55, 0)]),
        'ZC_L_正常左大臂': rotation([(0, 0), (.22, -28), (.55, 0)]),
    }}
    animations['Start'] = animations['Skill_1_Begin']
    animations['Die'] = {'bones': {'身体': rotation([(0, 0), (.15, 8), (.50, 73)])}}
    rig['events'] = {'OnAttack': {}}
    with tempfile.TemporaryDirectory() as temp:
        path = Path(temp) / 'aglaea.json'
        path.write_text(json.dumps(rig), encoding='utf-8')
        subprocess.run(['node', ROOT / 'local-art/anaxa-spine-3.8/export-skeleton.mjs',
                        path, dest / '1402.skel'], check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    build(parser.parse_args().source)
