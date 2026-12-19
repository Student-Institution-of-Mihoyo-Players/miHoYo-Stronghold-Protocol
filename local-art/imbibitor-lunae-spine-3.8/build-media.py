"""Build the supplied 1213 rig and combat clips. Usage: build-media.py <1213.zip>."""
import json
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

root = Path(__file__).resolve().parents[2]
dest = root / 'plugins/hsr-imbibitor-lunae/assets/spine/imbibitor-lunae'
dest.mkdir(parents=True, exist_ok=True)
with ZipFile(sys.argv[1]) as archive:
    rig = json.loads(archive.read('1213/1213_3.8/1213.json'))
    for ext in ('atlas', 'png'):
        (dest / ('1213.' + ext)).write_bytes(archive.read('1213/1213.' + ext))

# [ASSUMED] Open the sleeve before extending the forearm. Turn the head
# against the torso on release, then let both arms settle back to the idle.
def gesture(times, body, head, sleeve, wrist, rear):
    names = ('双人16', '双人19', '右大臂', '右大臂2', '双人5')
    return {'bones': {
        name: {'rotate': [{'time': t, 'angle': a} for t, a in zip(times, angles, strict=True)]}
        for name, angles in zip(names, (body, head, sleeve, wrist, rear))
    }}

rig['skeleton'].update(x=-120, y=0, width=234, height=349)
rig['bones'][0]['x'] -= 17
rig['bones'][0]['y'] += 55
clips = rig['animations']
clips['Idle'] = clips.pop('idel')
clips['Start'] = gesture([0, .2, .45], [-10, 4, 0], [8, -3, 0], [40, -8, 0], [10, 15, 0], [-25, 6, 0])
clips['Attack'] = gesture([0, .12, .3, .62], [0, 10, -9, 0], [0, -8, 6, 0],
                          [0, -25, 44, 0], [0, 22, 38, 0], [0, 18, -20, 0])
rig['events'] = {'OnAttack': {}}
clips['Attack']['events'] = [{'time': .3, 'name': 'OnAttack'}]
clips['Skill_1'] = gesture([0, .21, .42, .8], [0, 12, -15, 0], [0, -14, 10, 0],
                           [0, 100, 50, 0], [0, 18, 52, 0], [0, -65, 30, 0])
clips['Skill_1_Begin'] = gesture([0, .21, .42], [0, 12, -15], [0, -14, 10],
                                 [0, 100, 50], [0, 18, 52], [0, -65, 30])
clips['Skill_1_Loop'] = gesture([0, .22, .44], [-15, -12, -15], [10, 8, 10],
                                [50, 55, 50], [52, 47, 52], [30, 33, 30])
clips['Skill_1_End'] = gesture([0, .38], [-15, 0], [10, 0], [50, 0], [52, 0], [30, 0])
clips['Die'] = gesture([0, .14, .55], [0, -11, 75], [0, 13, 20], [0, 22, -11],
                       [0, 35, -8], [0, 12, -35])
with TemporaryDirectory() as tmp:
    path = Path(tmp) / 'rig.json'
    path.write_text(json.dumps(rig), encoding='utf-8')
    subprocess.run(['node', root / 'local-art/anaxa-spine-3.8/export-skeleton.mjs',
                    path, dest / '1213.skel'], check=True)

    # [ASSUMED] A jade echo of the supplied rig distinguishes the stationary
    # summon without requiring a second texture page or an unrelated asset.
    for slot in rig['slots']:
        slot['color'] = '8affeeed'
    rig['animations'] = {name: clips[name] for name in ('Start', 'Idle', 'Die')}
    rig.pop('events')
    path.write_text(json.dumps(rig), encoding='utf-8')
    subprocess.run(['node', root / 'local-art/anaxa-spine-3.8/export-skeleton.mjs',
                    path, dest / 'terrae.skel'], check=True)
    (dest / 'terrae.atlas').write_bytes((dest / '1213.atlas').read_bytes())
