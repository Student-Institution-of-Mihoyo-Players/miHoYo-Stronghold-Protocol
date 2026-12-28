# Little Giants (小小巨人)

[Design](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx#b-bs08fb4708). The English effect uses Little Giants. The Chinese glossary defines 庇护 as the strongest percentage reduction. Use the native Shelter status for physical and Arts damage. The English tooltip's decaying shield conflicts with that definition.

Cerydra, Sparkle, Fu Xuan, Huohuo, Tribbie and Clara count towards the two and three member thresholds. The test roster uses the shared bond ID `bond_x_currency_protocol_little_giants`. Character traits grant layers.

- Two members cover the four orthogonal neighbours. Three include the four diagonals. Members can cover each other.
- [ASSUMED] The centre tile and non-character units are excluded. Joint defense allies qualify. Overlaps use the strongest active provider once. Shelter refreshes on simulation ticks and expires within two ticks after coverage ends.
- [ASSUMED] Provisional DMG bonus is 20% plus 0.4 percentage points per layer. Shelter is 15% plus 0.1 percentage points per layer, capped at 50%. At 30 layers these are 32% and 18%. Keep the display parameter cap in sync with the blackboard.

Run `node --test --test-name-pattern="Little Giants" test/plugins/currency-roster-test.test.js`.
