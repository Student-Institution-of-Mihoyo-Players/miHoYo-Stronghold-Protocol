# Player-facing bond descriptions

Use this guide for Chinese and English bond cards. Keep detailed formulas, collision edge cases and implementation
assumptions in the design document. Preserve the actual mechanics during a text-only edit.

## Chinese conventions

- Use `【】` for a bond, e.g. `【开拓银轨】`. Use `「」` for named mechanics, devices, summons and special objects,
  e.g. `「界域定锚」`, `「银轨」` and `「帕姆王」`.
- Start every trigger or threshold clause on its own line with an ASCII angle-bracket label.
  Examples include `<3人口>`, `<100层>`, `<5人口>`, `<获得时>` and `<进入备战期时>`. Keep its effect on the same line.
  The initial label needs no leading blank line. Preserve the order specified by the design.
- State what happens, to whom, how often and for how long. Combine repeated hits into one rule. Distinguish
  the engine's control effects from damage-only carriages. Name the buff recipient and activation point once.
- State which effects scale and in what direction. Group effects that scale together. Omit the exact scaling
  formulas from the card when requested. Retain important fixed values and approved headline formulas such as
  engine damage. A test value must not silently become a promised final number.
- Leave late entry, collision sampling, coupler ownership, replay fallback and other engineering cases in the
  long-form reference. Keep a clear pending label for approved future milestones shown in the UI.

## Example card

```text
<3人口>获得「界域定锚」。开战及己方列车全部离场后，倒计时25秒（随层数缩短），星穹列车沿指定路线冲撞。
列车节数（含车头）等于上阵的不同成员数。每节对同一敌人仅命中1次。
车头造成4000+10×层数的物理伤害，眩晕1秒并向前击退2格。每节车厢仅造成车头基础伤害的20%。
车头离场后，【开拓银轨】成员攻击力提高，持续10秒。
<100层>获得「帕姆王」并解锁商店购买（待实装）。
<5人口>车头离场后沿途留下永久「银轨」。其上的敌人受到的伤害增加，移动速度降低，两项效果均随层数增强。
```

## Localization and display

1. Inspect `plugins/currency-protocol/modules/bonds/<slug>/bond.json` and the matching ID in
   `plugins/currency-protocol/i18n/en.json`. Check whether `descRaw` or a generated current-effect field
   takes display priority over `desc`. Keep the fields used by the popup consistent.
2. Use project-approved terms. For an unfamiliar HSR term, check the corresponding language on the game wiki or
   official material. Preserve custom names supplied by the designers. Keep trigger labels and line breaks in
   English, e.g. `<100 layers>` and `<5 members>`. Match the meaning, values and pending status.
3. Encode actual line breaks as `\n` in JSON strings. The bond popup uses `RichText`. Verify that literal labels
   survive `fillShowTags` and `parseRichText`, including on narrow screens. Avoid rewriting arbitrary angle
   brackets globally because the same renderer handles markup.
4. Refresh the plugin lock for plugin text changes. A copy-only edit with unchanged media needs no new asset ZIP.
   For an external HUD string, update the applicable public language packs and run strict i18n checks.
