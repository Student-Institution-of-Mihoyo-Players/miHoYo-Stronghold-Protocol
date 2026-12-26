# Follow-Up (追击)

[Design record](https://claude.ai/artifact/G1BYHTpFHgkvSbQ51YKpUx#b-bs12fb470c). The shared style ID is `bond_x_currency_protocol_follow_up`. March 7th (Preservation), Mydei, Robin, Feixiao, Aventurine, Tribbie and Xueyi count toward the board thresholds. Mydei replaces Ashveil in the test roster's Follow-Up list. Character traits own layer grants.

- **2 members** — Each deployed member grants itself and allied characters on the four adjacent orthogonal tiles 10 ATK SPD plus 0.8 per layer.
- **3 members** — Only Follow-Up characters generate KO. Each damaging Basic ATK or Skill hit adds 100 plus 0.2 per layer to that enemy. DoT and True DMG add none. When damage lowers HP strictly below accumulated KO, the source of that hit executes the enemy. The hit that adds KO can also execute.
- **5 members** — Add another 10% of damage dealt to KO on each qualifying hit. Bosses gain half the total.

At 30 layers the aura grants 34 ATK SPD. A hit dealing 100 damage grants 106 KO at 3 members or 116 at 5. Bosses receive 53 or 58 respectively. The card and simulation read the same blackboard. The base KO threshold uses the existing flat damage field `damage_value`.

[ASSUMED] Overlapping auras grant the strongest value once, including on a partner's characters. Summons receive no aura and cannot build KO. KO is shared per enemy across allied squads and persists between hits. The 5-member bonus uses actual HP removed. HP loss alone cannot trigger an execution.
