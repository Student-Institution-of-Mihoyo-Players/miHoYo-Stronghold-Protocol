# Stellaron Hunters (星核猎手)

The [design record](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx#b-bs07fb4707) lists Firefly, Silver Wolf LV.999, 千冶•刃, Blade and Kafka. In `currency-roster-test` they use IDs 040, 033, 019, 012 and 001. This list supersedes the workbook's Trailblazer entry. Existing character costs, traits and other bonds remain unchanged.

Deploy two distinct members before preparation opens to receive one Bounty. Three or more grant a second ticket that may be special. Equip a ticket to consume it and choose one of three targets for the next battle. The normal equipment replacement rule applies to a full carrier. Deactivation stops future grants. It leaves held tickets, accepted targets and permanent rewards intact.

## Provisional rules [ASSUMED]

- Only the second ticket rolls the special chance (20%). Layers do not affect it. Both tickets use existing equipment icons and stay out of the shop.
- Regular targets use the mode's single-target, single-battle, non-boss draft bounties with a positive kill payout. Standard bounty rules determine who gets the Funds.
- Special tickets use the three lowest-tier eligible bounty bosses, breaking ties in data order. The offer shows one reward per target. The first grants a random Tier II item, the second +5% ATK and the third +5% DEF. An exhausted Tier II pool falls back to +5% ATK. Permanent bonuses stack for all the owner's operators through the end of the match.
- Only a kill pays. The ticket owner receives the special reward at settlement, including when a joint-defense helper finishes the target. A leak with no subsequent kill, a summon or an unspawned target earns nothing.

The chance and target selection live in `server/sim/content/bonds/stellaronHunters.js`. The stat blackboards and item records live in `bounties.json`. Keep the localized descriptions in sync when tuning rewards.
