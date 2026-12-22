// Temporary currency-roster-test defaults only. Grid rows face right. The origin o is hittable.
import { deploymentForAttack } from './hsrCombat.js';
const front = 'ox';
const arc = 'xxx-/oxxx/xxx-';
const box = '-xxx/oxxx/-xxx';
const wide = 'xxxx/oxxx/xxxx';
const centered = 'xxxx/xoxx/xxxx';
const cross = '--x--/-xxx-/xxoxx/-xxx-/--x--';
const large = '-xx-/xxxx/xoxx/xxxx/-xx-';
const long = 'xxxxx/oxxxx/xxxxx';
const cone = 'xxx--/xxxx-/oxxxx/xxxx-/xxx--';
const wings = '-xx/oxx/-xx';
const line = 'oxx';
const half = { atkScale: 0.5 };
const splash = { splashRadius: 1, splashScale: 0.5 };
const blast = { ...half, ...splash };
const full = { ...blast, splashScale: 1 };
const medic = { healScale: 0.5 };
const wind = { healMaxHpRatio: 0.1 };

// Roster suffix, attack kind, block count,
// attack grid, exceptional basic behavior. Only exceptions specify placement.
const artsDefaults = new Set(['005', '026', '030', '042', '047']);
const roster = new Map();

function entry(id, kind, block, grid, basic = {}, placementOverride) {
  const position = placementOverride ?? deploymentForAttack(kind);
  const dmgType = kind === 'heal' ? 'heal' : artsDefaults.has(id) ? 'arts' : 'phys';
  const rule = { position, block, grid, basic, kind, dmgType };
  roster.set('char_x_currency_roster_test_' + id, rule);
}
const melee = (id, ...args) => entry(id, 'melee', ...args);
const ranged = (id, ...args) => entry(id, 'ranged', ...args);
/** @param {(typeof medic | typeof wind) & { healRadius?: number, secondaryHeal?: number }} [basic] */
const heal = (id, block, grid, basic = medic) => entry(id, 'heal', block, grid, basic);

ranged('001', 0, cone); // 卡芙卡
melee('002', 5, wings); // 克拉拉
ranged('003', 1, long); // 丹恒•饮月
melee('004', 2, 'xxx--/oxxxx/xxx--', { ...half, maxTargets: 2 }); // 雪衣
melee('005', 1, box, full, 'RANGED'); // 翡翠
melee('006', 2, arc); // 阿格莱雅
melee('007', 1, '--xx/-xxx/xxxx/xoxx/xxxx/-xxx/--xx'); // 白厄
ranged('008', 1, cone); // 不死途
ranged('009', 1, cross); // 星神阿哈
heal('010', 2, large); // 帕姆王
ranged('011', 1, 'xxx-/xxxx/oxxx/xxxx/xxx-', splash); // 希露瓦
melee('012', 5, '-x-/oxx/-x-'); // 刃
ranged('013', 1, centered); // 寒鸦
heal('014', 1, wide, { ...medic, healRadius: 1, secondaryHeal: 0.5 }); // 藿藿
melee('015', 2, wings, blast); // 黄泉
ranged('016', 1, centered, blast); // 缇宝
heal('017', 1, large, wind); // 风堇
ranged('018', 1, cross); // 昔涟
melee('019', 4, 'x-/ox/x-', full); // 千冶•刃
ranged('020', 1, wings); // 姬子•启行
ranged('021', 1, wide, splash); // 砂金•戏浪
ranged('022', 4, line, {}, 'MELEE'); // 砂金
heal('023', 1, wide); // 罗刹
melee('024', 3, 'o'); // 符玄
melee('025', 3, wings); // 镜流
ranged('026', 1, wide); // 椒丘
melee('027', 2, arc); // 飞霄
melee('028', 0, 'xxx/xox/xxx', blast); // 乱破
ranged('029', 1, cross); // 大丽花
melee('030', 2, front, full); // 赛飞儿
melee('031', 2, arc); // 遐蝶
entry('032', 'none', 1, cross, { noAttack: true }, 'RANGED'); // 爻光
ranged('033', 0, 'xxx-/xxxx/oxxx/xxxx/xxx-'); // 银狼LV.999
melee('034', 3, front, { ...full, splashRadius: 0.5 }); // 开拓者
heal('035', 0, large); // 娜塔莎
heal('036', 1, centered); // 白露
melee('037', 2, 'o'); // 云璃
melee('038', 2, '-x-/oxx/-x-'); // 花火
ranged('039', 1, cross); // 知更鸟
melee('040', 2, arc); // 流萤
ranged('041', 1, centered); // 星期日
ranged('042', 0, long, splash); // 大黑塔
melee('043', 2, front, blast); // 万敌
melee('044', 2, wings); // 海瑟音
melee('045', 2, '-x/ox/-x'); // 绯英
ranged('046', 1, large); // 知更鸟•晴歌
ranged('047', 0, box, blast); // 瓦尔特
ranged('048', 1, 'xxx/oxx/xxx'); // 托帕&账账
melee('049', 2, front); // 景元
ranged('050', 1, wide, splash); // 桂乃芬
heal('051', 1, centered, { ...medic, healRadius: 1, secondaryHeal: 1 }); // 灵砂
ranged('052', 2, line, {}, 'MELEE'); // 三月七·存护
ranged('053', 1, arc); // 忘归人
ranged('054', 1, box); // 黑天鹅
ranged('055', 1, long); // 波提欧
ranged('056', 1, wide); // 那刻夏
ranged('057', 2, line, {}, 'MELEE'); // 刻律德菈
melee('058', 2, front); // 长夜月
ranged('059', 1, box); // 火花
melee('060', 3, 'o'); // 真珠

function cells(grid) {
  const rows = grid.split('/');
  const row = rows.findIndex((r) => r.includes('o'));
  const col = rows[row].indexOf('o');
  const result = [[0, 0]];
  rows.forEach((r, i) =>
    [...r].forEach((c, j) => {
      if (c === 'x') result.push([i - row, j - col]);
    }),
  );
  return result;
}

export function testRosterCombat(charId) {
  const rule = roster.get(charId);
  return rule ? { ...rule, rangeGrid: cells(rule.grid) } : null;
}
