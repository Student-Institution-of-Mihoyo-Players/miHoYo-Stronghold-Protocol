# HSR · Dan Heng • Imbibitor Lunae (丹恒·饮月)

Enable `currency-protocol` and `hsr-imbibitor-lunae` in a room started with
`SP_PLUGIN_SCRIPTS=sandbox npm start`. In Studio select this plugin, then **Try a battle** and **Run comparison**.
The single-operator trial checks the water bolts and area skill. Use a solo room to deploy the companion.

## Deployment

Deploy the tier-5 Caster, choose a facing and select Counter, Combo, Summon or Defender.
Imbibitor Lunae also belongs to Trailblaze Silver Rail and the High-Cloud Quintet.
Each of his bonds gains 20 temporary layers (40 for elite). Moving or rotating keeps the style, withdrawing
removes the bonus, and deploying again offers a new choice. Deploy Dan Heng • Permansor Terrae
(丹恒·腾荒) from the bench on any free legal ground tile. He blocks five, cannot attack and
retaliates for 20% of the owner's current ATK as True damage after losing HP to an enemy.

## Combat

The [character and summon records](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx) are under
开拓银轨 → 丹恒·饮月 → 丹恒·腾荒. The basic attack hits one target for 100% ATK.
The skill deals 300% ATK to all enemies in the 3×5 attack grid, including airborne enemies.
It starts with 5 of 20 SP, recovers naturally and has a 5s cooldown. A train departure
immediately grants another cast. Five Knights Synergy also grants an extra cast, which waits for an enemy in range.
When Counter is selected and active, 40% of damage to
a non-Counter operator is shared among deployed Counter members. The companion takes
the owner's share while present. Other members keep their shares.

### Prototype defaults [ASSUMED]

- The record leaves base stats blank. The Caster has 1800/2350 HP, 620/810 ATK, 150/195 DEF,
  20 RES, a 1.6s interval and 22 DP. Both forms deal Arts damage and block one.
  The companion has 3800/5000 HP, 420/560 DEF and 20 RES. He leaves with the owner.
- Extra casts consume neither SP nor the normal cooldown. A matching `hsr:trainDeparture` from the shared Space Anchor
  schedule triggers an immediate extra cast; the High-Cloud Quintet's Five Knights Synergy queues at most one extra
  cast, retained until a target is in range or the deployment ends.
  Counter transfers resolved damage and
  returns it to the owner when the companion is absent. This plugin implements the
  sharing needed for the talent. It does not assign unspecified team HP or reflection scaling.
- The supplied 1213 export contains idle and emotes. Combat clips use a 0.30s attack cue.
  The companion uses a jade-tinted echo of that rig until separate source art is available.
  The avatar, portrait, illustration and skill icon follow the [shared HSR art standard](../../docs/PLUGIN-GUIDE.md#currency-protocol-character-art) and are built by `local-art/hsr-media-tools/build-art.py`.
  Terrae's avatar is his own thumbnail. Voice banks are absent. See [BWIKI](https://wiki.biligame.com/sr/饮月) and the
  [voice index](https://honkai-star-rail.fandom.com/wiki/Dan_Heng_•_Imbibitor_Lunae/Voice-Overs).

## Rebuild and verify

From the repository root, run

```bash
python3 local-art/imbibitor-lunae-spine-3.8/build-media.py <1213.zip>
node local-art/imbibitor-lunae-spine-3.8/build-effects.mjs
python3 local-art/hsr-media-tools/build-art.py <resources-dir> imbibitor-lunae
node tools/plugin.mjs pack hsr-imbibitor-lunae
node tools/plugin.mjs check hsr-imbibitor-lunae --strict
npm run package:plugin-assets -- hsr-imbibitor-lunae
npm run setup -- --no-assets --no-local --no-scenes --plugin-assets .cache/plugin-assets/hsr-imbibitor-lunae-1.0.2-assets.zip
node --test test/plugins/imbibitor-lunae.test.js
```

Set `CHROME_PATH` to the local Chrome executable for the effects builder if needed.
