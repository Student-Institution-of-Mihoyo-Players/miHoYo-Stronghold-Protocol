// The shared Button's tokens (public/css/components.css, docs/UI-STYLE.md §3): a button's face is always --btn-bg
// (--btn-bg-hover on hover), so a screen that sets it repaints every state, and --btn-sheen only lays see-through light
// and shade over that face. Review of #10: the primary pill's face had been an opaque --btn-sheen, so the briefing's
// Ready button kept the light pill under its own near-white loading text.
// The cascade below is the real stylesheets in their page order, read for compound button selectors
// (.a.b:disabled:hover …); a rule with a descendant combinator styles a context, not the button, and is skipped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { colourChannels } from '../../shared/plugins/theme.js';
import { CLASSIC_TOKENS } from '../../shared/uiThemePresets.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const index = readFileSync(join(ROOT, 'public/index.html'), 'utf8');
const SHEETS = [...index.matchAll(/<link rel="stylesheet" href="\/(css\/[^"]+\.css)"/g)].map((m) => `public/${m[1]}`);
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '');

/** :root roles of the built-in look. */
const ROOT_VALUES = {};
for (const block of strip(readFileSync(join(ROOT, 'public/css/theme.css'), 'utf8')).matchAll(/:root\s*\{([^}]+)\}/g)) {
  for (const [, n, v] of block[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) ROOT_VALUES[n] = v.trim();
}

/** Every rule of the page's stylesheets, in cascade order: { sels: string[], decls: [prop, value][], order }. */
const RULES = [];
for (const file of SHEETS) {
  const text = strip(readFileSync(join(ROOT, file), 'utf8')).replace(
    /@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g,
    '',
  );
  for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sels = m[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const decls = [...m[2].matchAll(/([\w-]+)\s*:\s*([^;]+)/g)].map(([, p, v]) => [p.trim(), v.trim()]);
    RULES.push({ sels, decls, order: RULES.length, file });
  }
}

const COMPOUND = /^(?:\.[\w-]+|:disabled|:hover|:not\(:disabled\))+$/;
/** Specificity of a compound selector, or -1 when it does not match the button. */
function matchSpec(sel, el) {
  if (!COMPOUND.test(sel)) return -1;
  let spec = 0;
  for (const [part] of sel.matchAll(/\.[\w-]+|:not\(:disabled\)|:disabled|:hover/g)) {
    if (part.startsWith('.')) {
      if (!el.classes.has(part.slice(1))) return -1;
    } else if (part === ':disabled') {
      if (!el.disabled) return -1;
    } else if (part === ':hover') {
      if (!el.hover) return -1;
    } else if (el.disabled) return -1; // :not(:disabled)
    spec += 1;
  }
  return spec;
}

/** The winning value of each property on the button. */
function computed(el) {
  /** @type {Record<string, { spec: number, order: number, value: string }>} */
  const won = {};
  for (const rule of RULES) {
    const spec = Math.max(-1, ...rule.sels.map((s) => matchSpec(s, el)));
    if (spec < 0) continue;
    for (const [prop, value] of rule.decls) {
      const prev = won[prop];
      if (!prev || spec > prev.spec || (spec === prev.spec && rule.order >= prev.order))
        won[prop] = { spec, order: rule.order, value };
    }
  }
  return Object.fromEntries(Object.entries(won).map(([k, v]) => [k, v.value]));
}

/** A colour value resolved to [r, g, b, a], or null. Custom properties come from the button, then the theme. */
function colour(value, props, theme, depth = 0) {
  if (depth > 8 || typeof value !== 'string') return null;
  const v = value.trim();
  if (v === 'transparent') return [0, 0, 0, 0];
  const ref = /^var\((--[\w-]+)(?:,\s*(.+))?\)$/.exec(v);
  if (ref) return colour(props[ref[1]] ?? theme[ref[1]] ?? ref[2], props, theme, depth + 1);
  const twin = /^rgb\(var\((--[\w-]+)-rgb\) \/ ([.\d]+)\)$/.exec(v);
  if (twin) {
    const ch = colourChannels(theme[twin[1]] ?? '');
    return ch ? [...ch.split(' ').map(Number), Number(twin[2])] : null;
  }
  const ch = colourChannels(v);
  if (!ch) return null;
  const alpha = /rgba?\([^)]*[,/]\s*([.\d]+)\s*\)$/.exec(v) || /^#[0-9a-f]{6}([0-9a-f]{2})$/i.exec(v);
  const a = alpha ? (alpha[1].length === 2 && v.startsWith('#') ? parseInt(alpha[1], 16) / 255 : Number(alpha[1])) : 1;
  return [...ch.split(' ').map(Number), a];
}

const over = (top, under) => top.slice(0, 3).map((c, i) => c * top[3] + under[i] * (1 - top[3]));
function luminance([r, g, b]) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

const THEMES = {
  astral: { ...ROOT_VALUES },
  classic: { ...ROOT_VALUES, ...CLASSIC_TOKENS },
  // a valid custom theme that inverts the primary pill: a dark face with white ink, the accents left as they are
  'dark-action': { ...ROOT_VALUES, '--action': '#1b1f4a', '--text-on-action': '#ffffff' },
};
const BUTTONS = {
  primary: ['btn', 'btn--primary', 'btn--md'],
  secondary: ['btn', 'btn--secondary', 'btn--md'],
  amber: ['btn', 'btn--amber', 'btn--md'],
  ice: ['btn', 'btn--ice', 'btn--md'],
  danger: ['btn', 'btn--danger', 'btn--md'],
  'briefing Ready (.brief-go)': ['btn', 'btn--primary', 'btn--xl', 'brief-go'],
  'draft confirm (.draft-confirm)': ['btn', 'btn--primary', 'btn--md', 'draft-confirm'],
  'spectator pill (.specpill)': ['btn', 'btn--secondary', 'btn--sm', 'specpill'],
};
// Button `loading` is disabled too (ui/components.js)
const STATES = {
  normal: {},
  hover: { hover: true },
  active: { add: ['is-active'] },
  disabled: { disabled: true },
  loading: { disabled: true, add: ['is-loading'] },
};

test('the cascade reads the real button rules', () => {
  assert.ok(SHEETS.includes('public/css/components.css') && SHEETS.includes('public/css/screens/briefing.css'));
  const p = computed({ classes: new Set(BUTTONS.primary), disabled: false, hover: false });
  assert.equal(p['--btn-bg'], 'var(--action)');
  assert.equal(
    computed({ classes: new Set(BUTTONS['briefing Ready (.brief-go)']), disabled: true, hover: false })['--btn-fg'],
    'var(--text-hi)',
  );
});

test('--btn-sheen is only see-through light and shade: it never hides the --btn-bg face a screen sets', () => {
  const bad = [];
  for (const rule of RULES) {
    for (const [prop, value] of rule.decls) {
      if (prop !== '--btn-sheen' || value === 'none') continue;
      // every colour in the gradient: rgba / twin with alpha < 1, or transparent
      const stops =
        value.match(/rgb\(var\([^)]*\)[^)]*\)|rgba?\([^)]*\)|var\(--[\w-]+\)|#[0-9a-f]{3,8}\b|transparent/gi) || [];
      for (const s of stops) {
        const c = colour(s, {}, THEMES.astral);
        if (!c || c[3] >= 1) bad.push(`${rule.file}: ${rule.sels.join(', ')} { --btn-sheen: … ${s} … }`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('every button consumer keeps readable ink on its own face in each state, under Astral, Classic and a dark-action theme', () => {
  const failures = [];
  for (const [themeName, theme] of Object.entries(THEMES)) {
    const page = colour('var(--bg-0)', {}, theme);
    for (const [name, classes] of Object.entries(BUTTONS)) {
      for (const [stateName, st] of Object.entries(STATES)) {
        const el = { classes: new Set([...classes, ...(st.add || [])]), disabled: !!st.disabled, hover: !!st.hover };
        const props = computed(el);
        const faceValue = el.hover && !el.disabled ? props['--btn-bg-hover'] : props['--btn-bg'];
        const face = colour(faceValue, props, theme);
        const ink = colour(props['--btn-fg'], props, theme);
        if (!face || !ink) {
          failures.push(`${themeName} ${name} ${stateName}: unresolved ${faceValue} / ${props['--btn-fg']}`);
          continue;
        }
        const ratio = contrast(over(ink, over(face, page)), over(face, page));
        // WCAG AA for bold large text is 3:1; a disabled control is exempt, but its label still has to be legible
        const need = el.disabled ? 2 : 3;
        if (ratio < need)
          failures.push(
            `${themeName} · ${name} · ${stateName}: ${ratio.toFixed(2)}:1 (${faceValue} / ${props['--btn-fg']})`,
          );
      }
    }
  }
  assert.deepEqual(failures, []);
});

test('a screen that sets --btn-bg repaints every state of a primary button, the loading state included', () => {
  for (const [stateName, st] of Object.entries(STATES)) {
    const el = {
      classes: new Set([...BUTTONS['briefing Ready (.brief-go)'], ...(st.add || [])]),
      disabled: !!st.disabled,
      hover: !!st.hover,
    };
    const props = computed(el);
    const face = el.hover && !el.disabled ? props['--btn-bg-hover'] : props['--btn-bg'];
    assert.notEqual(face, 'var(--action)', `${stateName}: the briefing's own face, not the shared pill`);
    const sheen = props['--btn-sheen'];
    assert.ok(
      !sheen || sheen === 'none' || !/var\(--action\)/.test(sheen),
      `${stateName}: no action colour laid over it`,
    );
  }
});
