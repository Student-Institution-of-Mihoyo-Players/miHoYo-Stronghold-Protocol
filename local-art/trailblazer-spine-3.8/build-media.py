"""Build combat clips from the supplied PlanetFes Boy Spine 3.8 export."""
import json
import shutil
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

root = Path(__file__).resolve().parents[2]
source = Path(sys.argv[1])
base = 'UI_Spine_PlanetFes_Boy'
out = root / 'plugins/hsr-trailblazer/assets/spine/trailblazer'
out.mkdir(parents=True, exist_ok=True)
rig = json.loads((source / (base + '_导出') / (base + '.json')).read_text(encoding='utf-8-sig'))

# Most bones disable scale inheritance. Scale distances in local space instead.
def scale(record):
    for key in ('x', 'y', 'length', 'softness'):
        if key in record:
            record[key] *= 0.38

for group in ('bones', 'transform', 'ik'):
    for item in rig[group]:
        scale(item)
for timelines in rig['animations']['Idle']['bones'].values():
    for frame in timelines.get('translate', []):
        scale(frame)
parts = rig['skins'][0]['attachments']
# Unused editor path. The supplied rig has no path constraints.
assert not rig.get('path')
del parts['骰子']
for group in parts.values():
    for mesh in group.values():
        v = mesh['vertices']
        if len(v) == len(mesh['uvs']):
            mesh['vertices'] = [x * 0.38 for x in v]
        else:
            i = 0
            while i < len(v):
                count = v[i]
                i += 1
                for _ in range(count):
                    v[i+1] *= 0.38
                    v[i+2] *= 0.38
                    i += 4
            assert i == len(v)
rig['skeleton'].update(x=-157, y=0, width=278, height=410)

# [ASSUMED] Wind up the torso, then extend the forward arm and follow through.
def clip(times, torso, arm, elbow, offhand):
    return {'bones': {bone: {'rotate': [{'time': t, 'angle': a} for t, a in zip(times, angles, strict=True)]}
                      for bone, angles in zip(('bone2', '骨骼18', '骨骼19', '骨骼14'),
                                              (torso, arm, elbow, offhand))}}

clips = rig['animations']
clips['Start'] = clip([0,.18,.36], [-12,5,0], [32,-5,0], [20,5,0], [-26,8,0])
clips['Attack'] = clip([0,.13,.28,.56], [0,10,-14,0], [0,-30,62,0], [0,48,4,0], [0,30,-24,0])
clips['Attack']['events'] = [{'time': .28, 'name': 'OnAttack'}]
clips['Skill_1_Begin'] = clip([0,.15,.32], [0,16,-18], [0,112,74], [0,38,-8], [0,-45,54])
clips['Skill_1_Loop'] = clip([0,.16,.32], [-18,-15,-18], [74,78,74], [-8,0,-8], [54,50,54])
clips['Skill_1_End'] = clip([0,.3], [-18,0], [74,0], [-8,0], [54,0])
clips['Skill_1'] = clip([0,.15,.32,.62], [0,16,-18,0], [0,112,74,0], [0,38,-8,0], [0,-45,54,0])
clips['Die'] = {'bones': {'骨骼39': {'rotate': [{'angle': 0}, {'time': .18, 'angle': -8}, {'time': .55, 'angle': 80}]}}}
rig['events'] = {'OnAttack': {}}
with TemporaryDirectory() as tmp:
    path = Path(tmp) / 'rig.json'
    path.write_text(json.dumps(rig), encoding='utf-8')
    subprocess.run(['node', root / 'local-art/anaxa-spine-3.8/export-skeleton.mjs', path, out / 'trailblazer.skel'], check=True)
atlas = (source / (base + '.atlas')).read_text(encoding='utf-8')
(out / 'trailblazer.atlas').write_text(atlas.replace(base + '.png', 'trailblazer.png'), encoding='utf-8')
shutil.copyfile(source / (base + '.png'), out / 'trailblazer.png')
