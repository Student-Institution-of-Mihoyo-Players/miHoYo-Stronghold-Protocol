# Pom-Pom King · 帕姆王

[Tier V design](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx) · express_rail

Basic attacks heal for 50% ATK. Train impacts heal allies in range for 100% ATK. Send an extra train down the lane Pom-Pom King is facing.

Gain 1 / 2 Train Modification Component(s) at prep start.

The character uses the supplied roster art and two-sticker Spine from slot 010. No voice or custom skill icon is included. Basic attack grids and damage types follow the project combat table.

Install the unified V5 plugin media bundle with `npm run setup -- --no-assets --no-local --no-scenes --plugin-assets <path/to/miHoYo-Stronghold-Protocol-assets.zip>` (or sync locally from the companion assets repository with `npm run assets:pull -- --local`).

At 100 Silver Rail layers, grant one copy and unlock regular shop rolls. Preparation components accumulate in the player counter `silverRail:components`. No component spending rule is defined. The extra train reuses the live Silver Rail launch, impact, and track logic while leaving scheduled departures untouched.
