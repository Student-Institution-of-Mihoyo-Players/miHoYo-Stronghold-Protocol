# HSR · Mydei (万敌)

Enable `currency-protocol` and `hsr-mydei` in the room. Mydei is a tier-2 melee Guard with two block in both forms. His faction bonds are Beast Garden and The Grand Restaurant. Follow-Up is his combat style bond.

Each activation of Mydei's On Obtain trait grants one stack for this round. When a character with an On Obtain trait is acquired, spend one existing stack to trigger the whole trait one additional time. This includes Mydei himself. Consume the stack before granting new ones. The Grand Restaurant adds a separate extra trigger, so acquiring Mydei with both bonuses spends one stack and grants three.

Every 200 HP lost or restored grants 1 SP and adds 10% to the next skill multiplier. The first three lethal hits set HP to 50% of maximum.

## Throne of Bones (诛天焚骨的王座)

Mydei starts at 12/30 SP and gains SP when hit. He auto-casts only when a ground enemy is in his attack range, instantly dealing 100% ATK as Physical damage to each enemy in that range (including flyers) and stunning them for three seconds. The skill has an eight-second cooldown and consumes all accumulated damage bonuses.

For reference, the original kit also includes the basic attack 踏破征途的誓言, the enhanced skills 弑王成王 and 弑神登神, the ultimate 诛天焚骨的王座, the talent 以血还血, and the technique 折戟臣服的监牢. [BWIKI character skills](https://wiki.biligame.com/sr/万敌)

Archive panel (normal / elite): 2500 / 3250 HP, 440 / 550 ATK, 280 / 350 DEF and a 1.2-second attack interval. [ASSUMED] Physical damage and 13 deployment cost. The shared bond plugin provides member counts and thresholds for The Grand Restaurant and Follow-Up.

## Media and installation

The model uses the 1404 archive's Spine 3.8 rig and idle with battle-specific punch, skill and downed animations. Rebuild it with `python3 local-art/mydei-spine-3.8/build-media.py <1404-archive.zip>`. The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`.

The character's Chinese battle lines play on these events. [BWIKI voice catalogue](https://wiki.biligame.com/sr/万敌/语音) · [Fandom Chinese voice-overs](https://honkai-star-rail.fandom.com/wiki/Mydei/Voice-Overs/Chinese)

| Event                | Source                                                                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Selection (`select`) | Battle Begins: Weakness Break 01 (`VO_ZH_Mydei_Battle_Begins_-_Weakness_Break_01.ogg`)                                                                                                      |
| Deployment (`place`) | Return to Battle 01 (`VO_ZH_Mydei_Return_to_Battle_01.ogg`)                                                                                                                                 |
| Battle start         | [回合开始·一](https://patchwiki.biligame.com/images/sr/e/e0/0zxnh2h0vq0ffu5lpam84hk56svmjl5.mp3)                                                                                            |
| Basic attack         | [普攻](https://patchwiki.biligame.com/images/sr/f/fc/as9qi14bt19nrtp85rhcjaustbn9agn.mp3)                                                                                                   |
| Skill (two variants) | [战技·一](https://patchwiki.biligame.com/images/sr/f/f1/kym7dclc4we7vx7a6r4ctqfmwykx9gt.mp3) · [战技·二](https://patchwiki.biligame.com/images/sr/0/08/m56iyk6qfeghfduylykiypkoncuizjb.mp3) |
| Downed               | [无法战斗](https://patchwiki.biligame.com/images/sr/1/16/dcnu02wsaedujbnjhji2xglsomhy64v.mp3)                                                                                               |

From the project root, package media with `npm run package:plugin-assets -- hsr-mydei` and `npm run package:plugin-assets -- currency-protocol`. Install the two matching media ZIPs from one directory with `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <directory>`. The installer verifies each file against its plugin lock.
