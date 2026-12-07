// The Astral menus layer (public/css/screens/menus-astral.css, docs/UI-STYLE.md §4): Currency Wars' dialogs and full-screen
// menus on Stronghold Protocol's layout — the shared dialog, 设置, 游戏版本, 大厅背景与音乐, 成就统计, 玩法说明, S.W.E.E.P.,
// 选择模拟协议 and 选择同盟方式. It loads in page order, steps aside for an official-art theme, hides only decoration, keeps
// its keyframes to itself, sets an element's own style aside only where the event's pictures are inline, and keeps its
// inks readable in the built-in look and in Classic. The built-in look draws its rank emblem where the official-art look
// shows the event's pictures. The layout is measured in Chrome: test/ui/menus-astral.browser.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { colourChannels } from '../../shared/plugins/theme.js';
import { CLASSIC_TOKENS } from '../../shared/uiThemePresets.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '');
const LAYER = 'public/css/screens/menus-astral.css';
const CSS = strip(read(LAYER));
/** The layer's style rules (selector by selector) with their declarations; @keyframes steps are not rules. */
const RULES = [];
for (const m of CSS.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  const head = m[1].replace(/^[\s\S]*@(media|supports)[^{]*$/, '').trim();
  const decls = Object.fromEntries(
    [...m[2].matchAll(/([\w-]+)\s*:\s*([^;]+)/g)].map(([, p, v]) => [p.trim(), v.trim()]),
  );
  for (const sel of head
    .split(/,(?![^(]*\))/)
    .map((s) => s.trim())
    .filter(Boolean))
    RULES.push({ sel, decls, body: m[2] });
}
const ROOTV = {};
for (const block of strip(read('public/css/theme.css')).matchAll(/:root\s*\{([^}]+)\}/g)) {
  for (const [, n, v] of block[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) ROOTV[n] = v.trim();
}
const G = 'html:not([data-sp-official]) ';
const rule = (sel) => {
  const r = RULES.find((x) => x.sel === G + sel);
  assert.ok(r, `rule ${sel}`);
  return r.decls;
};

test('the pages load the layer after the lobby layer (its shapes) and before devices.css and the interface theme', () => {
  for (const page of ['public/index.html', 'public/dev/game-mock.html']) {
    const html = read(page);
    const at = (p) => html.indexOf(`href="${p}"`);
    const layer = at('/css/screens/menus-astral.css');
    assert.ok(layer > 0, page);
    for (const s of [
      '/css/components.css',
      '/css/screens/lobby.css',
      '/css/screens/sweep.css',
      '/css/screens/stats.css',
      '/css/screens/guide.css',
      '/css/screens/lobby-astral.css',
    ]) {
      if (at(s) > 0 || s === '/css/screens/lobby-astral.css')
        assert.ok(layer > at(s) && at(s) > 0, `${page}: after ${s}`);
    }
    assert.ok(
      layer < at('/css/devices.css') && layer < at('/css/ui-theme.css'),
      `${page}: before devices.css and ui-theme.css`,
    );
  }
  // the shapes it borrows are the lobby layer's
  for (const v of ['--cw-oct', '--cw-diamond', '--cw-facet', '--astral-sky'])
    assert.match(strip(read('public/css/screens/lobby-astral.css')), new RegExp(`${v}:`), v);
});

test('every rule steps aside for an official-art theme', () => {
  assert.ok(RULES.length > 150, `reads the layer (${RULES.length} rules)`);
  assert.deepEqual(
    RULES.filter((r) => !r.sel.startsWith(G)).map((r) => r.sel),
    [],
  );
});

test('its keyframes are its own: a keyframes name is global, and the official look keeps the stamp and scenes of lobby.css', () => {
  const own = [...CSS.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
  assert.ok(own.length >= 2);
  const others = new Set();
  for (const dir of ['public/css', 'public/css/screens']) {
    for (const f of readdirSync(join(ROOT, dir)).filter((x) => x.endsWith('.css') && join(dir, x) !== LAYER)) {
      for (const m of strip(read(join(dir, f))).matchAll(/@keyframes\s+([\w-]+)/g)) others.add(m[1]);
    }
  }
  assert.deepEqual(
    own.filter((n) => others.has(n)),
    [],
    'a keyframes name another sheet defines',
  );
});

test("only decoration is hidden: English captions, the event's drawings and official art, brackets and corner marks", () => {
  const hidden = RULES.filter((r) => r.decls.display === 'none' || r.decls.visibility === 'hidden').map((r) =>
    r.sel.slice(G.length),
  );
  const allowed = [
    // the English captions (MicroLabel and the fixed ones) and the 设置 brackets
    /^\.modal__head > \.micro$/,
    /^\.modal__box\.setdlg \.sw-sec__name > \.micro$/,
    /^\.modal__box \.set-row__label > \.micro$/,
    /^\.lmedia__head > \.micro$/,
    /^\.bgset__en$/,
    /^\.proto-title__mode i$/,
    /^\.guide__titles > \.micro$/,
    /^\.guide__chmicro$/,
    /^\.sw \.sw-sec__name > i$/,
    /^\.achv__en$/,
    // the tone frame (the hairlines are the edge) and the mint tone's empty stripe
    /^\.modal__box\.brackets:not\(\.downm, \.eqr\)::after$/,
    /^\.guide__box\.brackets::after$/,
    /^\.modal__box--mint > \.modal__stripe$/,
    // the event's backdrops and drawings (aria-hidden), the ring and glow of 已选定, the rook mark's glyphs (its box stays)
    /^\.proto__bg$/,
    /^\.sw__bg$/,
    /^\.sw__lines$/,
    /^\.pcard__glow$/,
    /^\.pcard__ring$/,
    /^\.mf-art text$/,
    /^\.sw-hero__c$/,
    /^\.achv__banner::before$/,
    /^\.proto-foot \.proto-start__mark > \*$/,
    // official art (the built-in look draws none): the banner's logo and mark, the statistics' frames and icons
    /^\.achv__logo(-text)?$/,
    /^\.achv__mark$/,
    /^\.achv \.st-titlehex__decoration$/,
    /^\.achv \.st-record-heading__icon$/,
    /^\.achv \.st-record__(decoration|icon)$/,
    /^\.achv \.st-(bond|strategy)-frame$/,
  ];
  for (const s of hidden)
    assert.ok(
      allowed.some((re) => re.test(s)),
      `${s} is not a known decoration`,
    );
  // the decorations are what they say: aria-hidden drawings, literal captions
  const lobby = read('public/js/screens/lobby.js');
  assert.match(lobby, /<div class="proto__bg" aria-hidden="true"><\/div>/);
  assert.match(lobby, /<span class="proto-start__mark" aria-hidden="true"\s*>/);
  assert.match(
    lobby,
    /<span class="proto-title__mode"><\$\{Icon\} name=\$\{card\.icon\} \/>\$\{t\(card\.name\)\}<i>\$\{card\.en\}<\/i><\/span>/,
  );
  assert.match(read('public/js/ui/allyArt.js'), /aria-hidden="true"/);
  // nothing a player reads is hidden: names, values, tips, the version line of 更新说明
  for (const s of hidden)
    assert.doesNotMatch(
      s.split(/\s*[ >]\s*/).pop(),
      /__(name|label|value|count|desc|text|title|hint)\b|set-hint|release-notes-body/,
      s,
    );
  assert.equal(
    rule('.modal__box.release-notes .modal__head > .micro').visibility,
    'visible',
    "更新说明's version line stays",
  );
});

test("`!important` only sets aside the event's inline pictures in 成就统计 (screens/stats.js style=background-image)", () => {
  const imp = RULES.filter((r) => /!important/.test(r.body));
  assert.ok(imp.length >= 2);
  for (const r of imp) {
    assert.match(r.sel, /^html:not\(\[data-sp-official\]\) \.achv \./, r.sel);
    for (const [p, v] of r.body.matchAll(/([\w-]+)\s*:\s*([^;]+)/g))
      if (/!important/.test(v)) assert.equal(p.trim(), 'background-image', `${r.sel} { ${p} }`);
  }
  const stats = read('public/js/screens/stats.js');
  for (const k of ['headingBar', 'achievementItemSlot', 'achievementBondFrame', 'achievementBg', 'achievementBondTile'])
    assert.match(stats, new RegExp(`style=\\$\\{\`background-image:url\\(\\$\\{uiUrl\\([^)]*'statistics/${k}'`), k);
});

test("a dialog keeps its tone line (a red leave dialog's red), its own border and the boxes inside it", () => {
  // the layer sets no stripe colour of its own: .modal__box--red / --amber … keep theirs (components.css)
  assert.deepEqual(
    RULES.filter((r) => '--mstripe' in r.decls).map((r) => r.sel),
    [],
  );
  const box = rule('.modal__box:not(.downm, .eqr)');
  assert.equal(box['border-radius'], '0');
  assert.ok(!('border' in box) && !('border-width' in box), 'the border keeps its width (only its colours change)');
  // no border, padding, size or type metric a label's box depends on: those are measured in Chrome
  const metrics =
    /^(border(-(top|right|bottom|left))?(-width)?|padding(-\w+)?|margin(-\w+)?|width|min-width|max-width|height|min-height|max-height|font-size|line-height|gap|inset)$/;
  const sized = RULES.filter((r) =>
    Object.keys(r.decls).some((p) => metrics.test(p) && !/^border-.*color$/.test(p)),
  ).map(
    (r) =>
      `${r.sel.slice(G.length)} { ${Object.keys(r.decls)
        .filter((p) => metrics.test(p))
        .join(', ')} }`,
  );
  const allowedSized = [
    // pseudo-element faces and badges (no box of their own in the flow), the emblem, the diamonds
    /::(before|after|-webkit-slider-thumb|-moz-range-thumb) \{/,
    /^\.remb /,
    /^\.proto-emblem/,
    /^\.achv \.st-(achievement__bonds|top-bond__art|achievement__bond) \.bglyph /,
    // 设置: the slider's line drawn inside its box (border-color only), the 已选定 stamp's transform
    /^\.sw-disc img /,
    /^\.achv \.st-achievement__bonds \.bglyph \{ inset|^\.achv \.st-achievement__bonds \.bglyph \{/,
    // the tone line along the top edge (2px, as before; edge to edge now the corners are square)
    /^\.modal__box:not\(\.downm, \.eqr\) > \.modal__stripe \{ margin, height \}$/,
    // the zero-height English line of a 玩法说明 chapter (its width kept)
    /^\.guide__chmicro \{ height \}$/,
  ];
  for (const s of sized)
    assert.ok(
      allowedSized.some((re) => re.test(s)),
      `${s}: a size in the layer`,
    );
});

const THEMES = { astral: { ...ROOTV }, classic: { ...ROOTV, ...CLASSIC_TOKENS } };
const rgbOf = (v) => (colourChannels(v) || '0 0 0').split(' ').map(Number);
function colour(value, theme) {
  const v = value.trim();
  let m = /^var\((--[\w-]+)\)$/.exec(v);
  if (m) return colour(theme[m[1]], theme);
  m = /^color-mix\(in srgb, (.+?) ([\d.]+)%, (.+)\)$/.exec(v);
  if (m) {
    const a = colour(m[1], theme);
    const b = colour(m[3], theme);
    const p = Number(m[2]) / 100;
    return [0, 1, 2].map((i) => a[i] * p + b[i] * (1 - p));
  }
  return rgbOf(v);
}
const lum = ([r, g, b]) =>
  [r, g, b]
    .map((c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    })
    .reduce((a, x, i) => a + x * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

test('the light faces keep ink on them and the dark slabs white type (built-in look and Classic)', () => {
  const failures = [];
  for (const [name, th] of Object.entries(THEMES)) {
    const check = (label, ink, face, need = 4.5) => {
      const r = ratio(colour(ink, th), colour(face, th));
      if (r < need) failures.push(`${name} · ${label}: ${r.toFixed(2)}:1`);
    };
    // a light face's ink, against its darker stop (paper-2)
    check('the chosen difficulty card', rule('.pcard.is-on .pcard__name').color, 'var(--paper-2)');
    check('a chosen 规程等级 cell', rule('.ladder__cell.is-on').color, 'var(--paper)');
    check('创建同盟 on its light card', rule('.ally-card--create .ally-card__bar').color, 'var(--paper-2)');
    check('加入同盟 lit', rule('.ally-card__bar--join:not(:disabled)').color, 'var(--paper-2)');
    check('开始独立模拟 on the slab', rule('.proto-foot .proto-start').color, 'var(--paper-2)');
    check('a chosen language', rule('.set-seg button.is-on').color, 'var(--paper)');
    check('a chosen S.W.E.E.P. tab', rule('.sw-tab.is-on').color, 'var(--paper)');
    check('a chosen 玩法说明 chapter', rule('.guide__chapter.is-on').color, 'var(--paper)');
    check("游戏版本's 当前 tag", rule('.verpick__badge.is-current').color, 'var(--paper)');
    check(
      "an alliance's name on its diamond (no icon)",
      rule('.achv .st-top-bond__art .bglyph__txt').color,
      'var(--paper-2)',
    );
    // white type on the dark slabs and on the sky's floor
    check('a dialog title', rule('.modal__title').color, 'var(--bg-0)');
    check("a difficulty card's name", rule('.pcard__name').color, 'var(--bg-2)');
    check('a S.W.E.E.P. tab', rule('.sw-tab').color, 'var(--bg-0)');
    check("the protocol title on the sky's fallback", 'var(--text-hi)', 'var(--accent-800)');
  }
  assert.deepEqual(failures, []);
});

test("the built-in look draws its emblem where the official-art look shows the event's ship and radar; the top bar's white icons stay out of dialogs", () => {
  const lobby = read('public/js/screens/lobby.js');
  assert.match(
    lobby,
    /const official = useOfficialLook\(\);\n\s*if \(!official\) return html`<div class="proto-emblem" data-difficulty=\$\{difficulty\}><\$\{RankEmblem\} \/><\/div>`;/,
  );
  assert.match(
    lobby,
    /function AllyPicture\(\) \{\s*const official = useOfficialLook\(\);\s*return official\s*\? html`<\$\{RadarScene\} \/>`\s*: html`<div class="proto-emblem ally-emblem"><\$\{RankEmblem\} variant="link" \/><\/div>`;/,
  );
  assert.match(lobby, /<section class="ally-stage">\n\s*<\$\{AllyPicture\} \/>/);
  const emblem = read('public/js/ui/rankEmblem.js');
  assert.match(emblem, /aria-hidden="true"\s+focusable="false"/);
  assert.doesNotMatch(emblem, /<image|href=|url\(/, 'an original drawing, no picture');
  // review fix: 设置 and 大厅背景与音乐 open their Modal inside the lobby's top bar — its bare-icon rule is not theirs
  const la = strip(read('public/css/screens/lobby-astral.css'));
  for (const m of la.matchAll(/([^{}]*\.lobby-hub \.topbar \.btn[^{}]*)\{/g)) {
    for (const sel of m[1].split(/,(?![^(]*\))/))
      if (/\.topbar \.btn/.test(sel)) assert.match(sel, /:not\(\.modal \.btn\)/, sel.trim());
  }
});

test('every color-mix() in the layer is gated on @supports (a var() declaration cannot fall back to an earlier one)', () => {
  const gate = '@supports (color: color-mix(in srgb, red 50%, blue))';
  const open = [];
  const bad = [];
  for (let i = 0; i < CSS.length; i++) {
    if (CSS.startsWith(gate, i)) {
      open.push('gate');
      i = CSS.indexOf('{', i);
      continue;
    }
    if (CSS[i] === '{') open.push('rule');
    else if (CSS[i] === '}') open.pop();
    else if (CSS.startsWith('color-mix(', i) && !open.includes('gate'))
      bad.push(CSS.slice(Math.max(0, i - 60), i + 30).replace(/\s+/g, ' '));
  }
  assert.deepEqual(bad, []);
});

// ---- the cascade (audit of #27 at 1a712fed): the gate (html:not(...)) makes a generic layer rule outrank a base sheet's
// variant of the same element — 进阶效果's gold chip, 协议已失效's see-through box, 游戏版本's 预览 and warning — so a
// variant the base sheets style apart must be styled apart by the layer too
const baseRules = [];
for (const dir of ['public/css', 'public/css/screens']) {
  for (const f of readdirSync(join(ROOT, dir)).filter((x) => x.endsWith('.css') && !/astral/.test(x))) {
    for (const m of strip(read(join(dir, f)))
      .replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '')
      .matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      const props = [...m[2].matchAll(/([\w-]+)\s*:\s*([^;]+)/g)].map(([, p]) => p.trim());
      for (const sel of m[1]
        .replace(/^[\s\S]*@(media|supports)[^{]*$/, '')
        .split(/,(?![^(]*\))/)
        .map((s) => s.trim().replace(/\s+/g, ' '))
        .filter(Boolean))
        baseRules.push({ file: f, sel, props });
    }
  }
}
/** A selector's last compound and what comes before it; the classes of the compound (outside :not()) and those it excludes. */
const split = (sel) => {
  // (the last combinator outside parentheses: :not(.a, .b) holds a space of its own)
  let i = 0;
  for (let k = 0, depth = 0; k < sel.length; k++) {
    if (sel[k] === '(') depth++;
    else if (sel[k] === ')') depth--;
    else if (!depth && /[ >+~]/.test(sel[k])) i = k + 1;
  }
  const last = sel.slice(i);
  const bare = last.replace(/:not\([^)]*\)/g, '').replace(/::?[\w-]+(\([^)]*\))?/g, '');
  return {
    ctx: sel.slice(0, i).trim(),
    cls: bare.match(/\.[\w-]+/g) || [],
    not: [...last.matchAll(/:not\(([^)]*)\)/g)].flatMap((m) => m[1].match(/\.[\w-]+/g) || []),
    pseudo: /::?[\w-]/.test(last.replace(/:not\([^)]*\)/g, '')),
  };
};
const PAINT = /^(color|background(-color|-image)?|border(-(top|right|bottom|left))?-color|box-shadow)$/;
const paints = (a, b) =>
  a === b || (/^background/.test(a) && /^background/.test(b)) || (/border.*color/.test(a) && /border.*color/.test(b));

test('a variant the base sheets style apart (a modifier on the same element) stays apart under the layer', () => {
  const layer = RULES.map((r) => ({ ...r, ...split(r.sel.slice(G.length)), props: Object.keys(r.decls) }));
  const problems = [];
  // (an element by its own class, not a state alone — .is-on is many elements'; a base context that names none of the
  // layer's is another element of that class: the room's .rs-ready .icon is not 设置's)
  const ctxClasses = (c) => c.match(/\.[\w-]+/g) || [];
  for (const L of layer.filter((x) => x.cls.length === 1 && !x.pseudo && !/^\.(is|has)-/.test(x.cls[0]))) {
    const [k] = L.cls;
    for (const B of baseRules) {
      const b = split(B.sel);
      if (b.pseudo || !b.cls.includes(k) || b.cls.length < 2) continue;
      if (b.ctx && L.ctx && !ctxClasses(b.ctx).some((c) => ctxClasses(L.ctx).includes(c))) continue;
      for (const m of b.cls.filter((c) => c !== k && !L.not.includes(c))) {
        for (const p of B.props.filter((q) => PAINT.test(q) && L.props.some((lp) => paints(lp, q)))) {
          // the layer styles that variant in the same context (or a later rule of its own covers it)
          const covered = layer.some(
            (X) => X.ctx === L.ctx && X.cls.includes(k) && X.cls.includes(m) && X.props.some((xp) => paints(xp, p)),
          );
          if (!covered)
            problems.push(`${B.file}: ${B.sel} { ${p} } — the layer's ${L.sel.slice(G.length)} overrides it`);
        }
      }
    }
  }
  assert.deepEqual([...new Set(problems)], []);
});

test("the dialogs that paint their own box keep it: 协议已失效 (see-through) and 替换装备 (#14's face); the full screens are restyled on purpose", () => {
  const generic = RULES.find(
    (r) => /^html:not\(\[data-sp-official\]\) \.modal__box:not/.test(r.sel) && 'background' in r.decls,
  );
  assert.ok(generic, 'the generic dialog face');
  const skipped = split(generic.sel.slice(G.length)).not;
  const own = new Set(
    baseRules
      .filter((B) => /^\.modal__box\.[\w-]+$/.test(B.sel) && B.props.some((p) => /^(background|box-shadow)/.test(p)))
      .map((B) => B.sel.slice('.modal__box'.length)),
  );
  assert.ok(own.has('.downm') && own.has('.eqr'), [...own].join(' '));
  for (const v of own) {
    const restyled = RULES.some((r) => r.sel === `${G}.modal__box${v}` && 'background' in r.decls);
    assert.ok(skipped.includes(v) || restyled, `${v}: neither left alone nor restyled by the layer`);
  }
  assert.deepEqual(skipped.sort(), ['.downm', '.eqr'], "left alone: the see-through box and #14's face");
  for (const sel of RULES.map((r) => r.sel).filter(
    (s) =>
      /\.modal__box(\.brackets)?(:not[^ ]*)?( > \.modal__stripe|::after)$/.test(s) &&
      !/--mint|\.(proto|ally|sw|achv|guide)/.test(s),
  )) {
    assert.match(sel, /:not\(\.downm, \.eqr\)/, `${sel}: leaves the two alone`);
  }
});

test('the semantic chips keep their meaning: 进阶效果 gold with dark ink, 预览 and a warning amber in both seasons', () => {
  const failures = [];
  for (const [name, th] of Object.entries(THEMES)) {
    const gold = rule('.sw-fx__k.sw-fx__k--gold');
    const r = ratio(colour(gold.color, th), colour(gold.background, th));
    if (r < 4.5) failures.push(`${name} · 进阶效果: ${r.toFixed(2)}:1`);
    for (const sel of [
      '.verpick__badge.is-preview',
      '.verpick__row.is-reg .verpick__badge.is-preview',
      '.verpick__note.is-warn',
    ]) {
      const a = ratio(colour(rule(sel).color, th), colour('var(--bg-1)', th));
      if (a < 4.5) failures.push(`${name} · ${sel}: ${a.toFixed(2)}:1`);
    }
  }
  assert.deepEqual(failures, []);
  assert.equal(rule('.sw-fx__k.sw-fx__k--gold').background, 'var(--gold)');
  for (const sel of [
    '.verpick__badge.is-preview',
    '.verpick__row.is-reg .verpick__badge.is-preview',
    '.verpick__note.is-warn',
  ])
    assert.equal(rule(sel).color, 'var(--amber)', sel);
});

test('the generic dialog face never outranks a menu that restyles its own box: equal or lower specificity, and earlier in the layer', () => {
  // (review of the audit fixes: two chained :not()s outranked .modal__box.sw / .proto / .ally / .achv, and the sky gave
  // way to the dialog's near-black face; one :not() with a list counts as its most specific argument)
  const spec = (sel) => {
    const s = sel.replace(
      /:not\(([^)]*)\)/g,
      (m, a) =>
        ` ${
          a
            .split(',')
            .map((x) => x.trim())
            .sort((x, y) => y.length - x.length)[0]
        } `,
    );
    return [
      (s.match(/#[\w-]+/g) || []).length,
      (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+/g) || []).length,
      (s.match(/(^|[\s>+~])[a-z][\w-]*/g) || []).length,
    ];
  };
  const cmp = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
  const generic = RULES.findIndex(
    (r) => /^html:not\(\[data-sp-official\]\) \.modal__box:not\(/.test(r.sel) && 'background' in r.decls,
  );
  const own = RULES.map((r, i) => ({ ...r, i })).filter(
    (r) =>
      /^html:not\(\[data-sp-official\]\) \.modal__box\.[\w-]+$/.test(r.sel) &&
      Object.keys(r.decls).some((p) => /^(background|box-shadow|border)/.test(p)),
  );
  assert.ok(own.length >= 5, own.map((r) => r.sel).join(' '));
  for (const r of own) {
    assert.ok(cmp(spec(RULES[generic].sel), spec(r.sel)) <= 0, `${r.sel}: outranked by ${RULES[generic].sel}`);
    assert.ok(r.i > generic, `${r.sel}: before the generic face`);
  }
});
