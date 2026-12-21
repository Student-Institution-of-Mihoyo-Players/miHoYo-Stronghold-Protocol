// Compatibility for the existing compact HSR packages. Both forms and the test roster share
// the same design. Positions describe deployment only. Grid rows face right, o is also hittable.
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

// Roster suffix, standalone identifier, placement, block (null keeps the provisional stat),
// attack grid, exceptional basic behavior. Unlisted ranged/ground units use their placement.
const artsDefaults = new Set(['005', '026', '030', '042', '047']);
const roster = new Map();
const standalone = new Map();
function entry(id, key, position, block, grid, basic = {}, kind = position === 'RANGED' ? 'ranged' : 'melee') {
  const dmgType = kind === 'heal' ? 'heal' : artsDefaults.has(id) ? 'arts' : 'phys';
  const rule = { position, block, grid, basic, kind, dmgType };
  if (id) roster.set('char_x_currency_roster_test_' + id, rule);
  if (key) standalone.set('char_x_hsr_' + key, rule);
}
const ground = (id, key, ...args) => entry(id, key, 'MELEE', ...args);
const high = (id, key, ...args) => entry(id, key, 'RANGED', ...args);
const heal = (id, key, block, grid, basic = medic) => high(id, key, block, grid, basic, 'heal');

high('001', null, 0, cone); // 卡芙卡
ground('002', null, 5, wings); // 克拉拉
high('003', 'imbibitor_lunae_one', 1, long); // 丹恒•饮月
ground('004', null, 2, 'xxx--/oxxxx/xxx--', { ...half, maxTargets: 2 }); // 雪衣
high('005', null, 1, box, full, 'melee'); // 翡翠
ground('006', 'aglaea_one', 2, arc); // 阿格莱雅
ground('007', null, 1, '--xx/-xxx/xxxx/xoxx/xxxx/-xxx/--xx'); // 白厄
high('008', null, 1, cone); // 不死途
high('009', null, 1, cross); // 星神阿哈
heal('010', null, 2, large); // 帕姆王
high('011', null, 1, 'xxx-/xxxx/oxxx/xxxx/xxx-', splash); // 希露瓦
ground('012', null, 5, '-x-/oxx/-x-'); // 刃
high('013', null, 1, centered); // 寒鸦
heal('014', null, 1, wide, { ...medic, healRadius: 1, secondaryHeal: 0.5 }); // 藿藿
ground('015', null, 2, wings, blast); // 黄泉
high('016', null, 1, centered, blast); // 缇宝
heal('017', 'hyacine_one', 1, large, wind); // 风堇
high('018', null, 1, cross); // 昔涟
ground('019', null, 4, 'x-/ox/x-', full); // 千冶•刃
high('020', null, 1, wings); // 姬子•启行
high('021', null, 1, wide, splash); // 砂金•戏浪
ground('022', null, 4, line, {}, 'ranged'); // 砂金
heal('023', null, 1, wide); // 罗刹
ground('024', null, 3, 'o'); // 符玄
ground('025', null, 3, wings); // 镜流
high('026', null, 1, wide); // 椒丘
ground('027', 'feixiao_one', 2, arc); // 飞霄
ground('028', null, 0, 'xxx/xox/xxx', blast); // 乱破
high('029', null, 1, cross); // 大丽花
ground('030', 'cipher_one', 2, 'o', full); // 赛飞儿
ground('031', 'castorice_one', 2, arc); // 遐蝶
high('032', null, 1, cross, { noAttack: true }, 'none'); // 爻光
high('033', null, null, 'xxx-/xxxx/oxxx/xxxx/xxx-'); // 银狼LV.999
ground('034', 'trailblazer_one', 3, front, { ...full, splashRadius: 0.5 }); // 开拓者
heal('035', 'natasha_one', null, large); // 娜塔莎
heal('036', null, 1, centered); // 白露
ground('037', null, 2, 'o'); // 云璃
ground('038', null, 2, '-x-/oxx/-x-'); // 花火
high('039', null, 1, cross); // 知更鸟
ground('040', null, 2, arc); // 流萤
high('041', 'sunday_one', 1, centered); // 星期日
high('042', null, null, long, splash); // 大黑塔
ground('043', 'mydei_one', 2, front, blast); // 万敌
ground('044', 'hysilens_one', 2, wings); // 海瑟音
ground('045', null, 2, '-x/ox/-x'); // 绯英
high('046', null, 1, large); // 知更鸟•晴歌
high('047', 'welt_caster', null, box, blast); // 瓦尔特
high('048', null, 1, 'xxx/oxx/xxx'); // 托帕&账账
ground('049', null, 2, front); // 景元
high('050', 'guinaifen_one', 1, wide, splash); // 桂乃芬
heal('051', null, 1, centered, { ...medic, healRadius: 1, secondaryHeal: 1 }); // 灵砂
ground('052', 'march_test_one', 2, line, {}, 'ranged'); // 三月七·存护
high('053', null, 1, arc); // 忘归人
high('054', 'black_swan_one', 1, box); // 黑天鹅
high('055', null, 1, long); // 波提欧
high('056', 'anaxa_test_anaxa', 1, wide); // 那刻夏
ground('057', null, 2, line, {}, 'ranged'); // 刻律德菈
ground('058', 'evernight_test_evernight', 2, front); // 长夜月
high('059', null, 1, box); // 火花
ground('060', null, 3, 'o'); // 真珠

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

export function hsrCombat(pluginId, record) {
  const placeholder = pluginId === 'currency-roster-test';
  if (!placeholder && !pluginId?.startsWith('hsr-')) return null;
  const rule = (placeholder ? roster : standalone).get(record.charId);
  if (!rule) return { basic: {}, dmgType: record.attackKind === 'heal' ? 'heal' : 'phys' };
  return { ...rule, rangeGrid: cells(rule.grid) };
}
