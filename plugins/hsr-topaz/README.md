# Topaz & Numby

Ranged Physical. Damage transfers Proof of Debt to the victim, increasing damage taken by 15%, plus another 15% from summons. On activation, Topaz summons Numby on a ground tile within her range if absent or defeated. The next 3 charges deal an additional 100% ATK Physical damage and stun each enemy hit for 1s. SP recovery resumes after the third charge. Cooldown 10s. <On promotion> Gain 2 funds and 4 layers for each of her bonds.

Source: [design archive](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx). Numby uses its own supplied Planet Fes rig. Numby patrols at 0.3 tiles per second within Topaz’s range, reversing at the edge. Numby can cross friendly units and walkable roads where deployment is forbidden. Numby has zero Block in both forms. Sharing a tile leaves the stationary ally’s Block unchanged. A ground target in range interrupts patrol. Each dash travels 2 tiles and hits enemies along the path for 100% ATK. Numby returns after 0.3s if it dashes out of range.

Rebuild from the supplied local Spine and skill icon folders with `node local-art/trio-spine-3.8/build.mjs`. Cards use the verified roster 1.3.0 media. No voice bank was supplied. Install verified media with `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets .cache/plugin-assets/hsr-topaz-1.0.0-assets.zip`.
