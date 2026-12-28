# Girls Band (少女乐队)

[Design record](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx#b-bs10fb470a). The English heading and character tags use Girls Band. Sparxie, Robin, Rappa and Serval share this faction.

Count distinct deployed members. The two modes are mutually exclusive. Two or three members leave the bond inactive. [ASSUMED] Virtual count bonuses do not substitute for deployed performers.

- Solo grants two persistent layers at preparation start to the highest active stacking bond, including Girls Band itself. The match RNG picks one winner in a tie.
- Full Ensemble raises lower active layer counts to the band's starting count in each battle snapshot. Higher counts, inactive bonds and non-stacking bonds stay unchanged. The temporary difference never enters settlement or layer gain hooks. Real gains still use the original persistent count for the 999-layer cap; the displayed battle count is independently capped and the temporary floor is only shown for the active unfinished battle.

Run `node --test --test-name-pattern="Girls Band" test/plugins/currency-roster-test.test.js`.
