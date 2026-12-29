# HSR · Mydei (万敌)

Enable `currency-protocol` and `hsr-mydei` in the room. Mydei is a tier-2 melee Guard with two block in both forms. His faction bonds are Beast Garden and The Grand Restaurant. Follow-Up is his combat style bond.

On acquisition, repeat the next other character’s acquisition trait once this round. Every 200 HP lost or restored grants 1 SP and adds 10% to the next skill multiplier. The first three lethal hits set HP to 50% of maximum.

## Deaths are Legion, Regrets are None (万死无悔)

With 12 SP and an enemy in reach, Mydei spends half his current HP, stopping at 1 HP. Each enemy on his tile or any of its eight neighbors takes Arts damage equal to 25% of his maximum HP. He starts with 6 SP. His basic attack strikes one ground enemy in melee range.

The original skill consumes 50% of current HP and scales its Imaginary damage separately for a primary target and its neighbors. This Berserker adaptation uses the level-one adjacent-target multiplier uniformly around Mydei. [BWIKI skill reference](https://wiki.biligame.com/sr/万敌)

For reference, the original kit also includes the basic attack 踏破征途的誓言, the enhanced skills 弑王成王 and 弑神登神, the ultimate 诛天焚骨的王座, the talent 以血还血, and the technique 折戟臣服的监牢. [BWIKI character skills](https://wiki.biligame.com/sr/万敌)

[ASSUMED] The real-time adaptation uses Arts for Imaginary damage, a 0.65-second cast, and tier-2 stats of 2,400/3,000 max HP for normal/elite. The shared bond plugin provides member counts and thresholds for The Grand Restaurant and Follow-Up.

## Media and installation

The model uses the 1404 archive's Spine 3.8 rig and idle with battle-specific punch, skill and downed animations. Rebuild it with `python3 local-art/mydei-spine-3.8/build-media.py <1404-archive.zip>`. The shop, avatar and detail screens use the portrait, icon and splash art from the [BWIKI character page](https://wiki.biligame.com/sr/万敌). [Download the splash art](https://patchwiki.biligame.com/images/sr/6/62/tqa52hs54f5ktkz1p2oaw0rlqghzr3s.png)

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
