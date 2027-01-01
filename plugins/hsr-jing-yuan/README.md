# Jing Yuan

Melee Physical. Every two basic attacks grant Lightning-Lord one hit with no cap. At 10 or more hits, each such gain also restores 1 SP while the skill is inactive. Redeploys a fallen Lightning-Lord on its original tile. Adds 3 hits to Lightning-Lord and activates it. Each hit deals 100% ATK Physical damage to a random enemy in range. SP recovery resumes when all hits are spent. Cooldown 6s. <In battle> +1 ASPD per 3 High-Cloud Quintet layers.

Source: [design archive](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx). Lightning-Lord starts at zero hits. Its default attack behavior is idle outside an authorized skill hit. Without a target it waits, keeping its remaining hits. Lightning-Lord uses the generic token display.

Rebuild from the supplied local Spine and skill icon folders with `node local-art/trio-spine-3.8/build.mjs`. Cards use the verified roster 1.3.0 media. No voice bank was supplied. Install verified media with `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets .cache/plugin-assets/hsr-jing-yuan-1.0.0-assets.zip`.
