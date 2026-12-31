# The Grand Restaurant (黄金大饭店)

[Chinese and English design](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx#b-bs11fb470b) · `bond_x_currency_protocol_grand_restaurant`

The name follows the English heading and character list. Mydei (2), Castorice (3), Cyrene (4) and Phainon (5)
count once per distinct character across the board and regular bench. Temporary overflow slots do not count.

- **3 members** — Check activation before acquiring a character. The third member does not repeat its own
  On Obtain trait. Subsequent characters of any bond receive one extra trigger. Each pass runs the full trait
  in its original order. Purchases, post-merge reward picks, character selections and character gifts all count.
  When three copies combine, the first two trigger their normal traits and the third triggers only the elite trait.
  In-place promotion, whether immediate or at the next round start, neither triggers On Obtain nor spends a Mydei stack.
- Mydei's stacks last for the current round. Each eligible On Obtain trait spends at most one existing stack
  before its first action, including Mydei's own trait. The Restaurant and Mydei each add one pass. A trait
  with several actions runs in full on every pass. Aha receives a free refresh and matching special shop per pass.
- Each pass of Mydei's trait grants one stack. With the Restaurant active, two successive Mydei acquisitions
  leave two stacks and then four (2 − 1 + 3). The next character with an On Obtain trait gets three passes
  and leaves three stacks. Characters without an On Obtain trait spend none.
- **Every 50 layers** — Record earned Bond Recruitment Letters in the owner's `grandRestaurant:pendingLetters`
  counter. The item is pending implementation. No substitute is issued and no inventory slot is consumed.
  [ASSUMED] Use permanent layers and catch up on activation, including thresholds reached while inactive.
  The counter is a high-water mark. Track deliveries separately when implementing the item.

Run `node --test --test-name-pattern "Grand Restaurant|Mydei repeats" test/plugins/currency-roster-test.test.js test/plugins/castorice.test.js`.
