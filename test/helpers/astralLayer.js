// test/helpers/astralLayer.js — reading a gated Astral layer (public/css/screens/*-astral.css, docs/UI-STYLE.md §4) for its
// static tests: the rules selector by selector, the theme's colours and contrast (built-in look and Classic), and the
// cascade check from #27's audit — the gate (html:not([data-sp-official])) adds specificity, so a generic layer rule
// outranks a base sheet's variant of the same element unless the layer styles that variant too.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { colourChannels } from '../../shared/plugins/theme.js';
import { CLASSIC_TOKENS } from '../../shared/uiThemePresets.js';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
export const read = (p) => readFileSync(join(ROOT, p), 'utf8');
export const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '');
export const G = 'html:not([data-sp-official]) ';
const noKeyframes = (t) => t.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');

/** A stylesheet's style rules, selector by selector: { sel, decls, body }; @media / @supports blocks are read through. */
export function rulesOf(file) {
  const out = [];
  for (const m of noKeyframes(strip(read(file))).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const head = m[1].replace(/^[\s\S]*@(media|supports)[^{]*$/, '').trim();
    const decls = Object.fromEntries(
      [...m[2].matchAll(/([\w-]+)\s*:\s*([^;]+)/g)].map(([, p, v]) => [
        p.trim(),
        v.trim().replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')'),
      ]),
    );
    for (const sel of head
      .split(/,(?![^(]*\))/)
      .map((s) => s.trim().replace(/\s+/g, ' '))
      .filter(Boolean))
      out.push({ sel, decls, body: m[2] });
  }
  return out;
}

/** The colour roles on :root, and the two looks a layer must keep readable. */
export const ROOTV = {};
for (const block of strip(read('public/css/theme.css')).matchAll(/:root\s*\{([^}]+)\}/g)) {
  for (const [, n, v] of block[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) ROOTV[n] = v.trim();
}
export const THEMES = { astral: { ...ROOTV }, classic: { ...ROOTV, ...CLASSIC_TOKENS } };
const rgbOf = (v) => (colourChannels(v) || '0 0 0').split(' ').map(Number);
/** A colour value (a role, a literal, a color-mix() of two) in a theme, as [r, g, b]. */
export function colour(value, theme) {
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
/** WCAG contrast of two colour values in a theme. */
export const contrast = (ink, face, theme) => {
  const [x, y] = [lum(colour(ink, theme)), lum(colour(face, theme))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

/** A colour as OKLab [L, a, b] (perceptual: hue = atan2(b, a), distance ×100 ≈ ΔE). */
export function oklab([r, g, b]) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [R, Gr, B] = [r, g, b].map(lin);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * Gr + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * Gr + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * Gr + 0.6299787005 * B);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

/** A selector's specificity [ids, classes, elements] (:not / :is / :has count their most specific argument; :where none). */
export function specificity(sel) {
  const n = [0, 0, 0];
  const close = (i) => {
    for (let d = 0; i < sel.length; i++) {
      if (sel[i] === '(') d++;
      else if (sel[i] === ')' && !--d) return i;
    }
    return sel.length;
  };
  const ident = (i) => {
    while (i < sel.length && /[\w-]/.test(sel[i])) i++;
    return i;
  };
  const args = (inner) => {
    const out = [];
    let d = 0,
      s = 0;
    for (let i = 0; i < inner.length; i++) {
      if (inner[i] === '(') d++;
      else if (inner[i] === ')') d--;
      else if (inner[i] === ',' && !d) {
        out.push(inner.slice(s, i));
        s = i + 1;
      }
    }
    return [...out, inner.slice(s)];
  };
  const cmp = (x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  for (let i = 0; i < sel.length;) {
    const c = sel[i];
    if (c === '#') {
      n[0]++;
      i = ident(i + 1);
    } else if (c === '.') {
      n[1]++;
      i = ident(i + 1);
    } else if (c === '[') {
      n[1]++;
      i = sel.indexOf(']', i) + 1;
    } else if (c === ':') {
      if (sel[i + 1] === ':') {
        n[2]++;
        i = ident(i + 2);
        continue;
      }
      const s = i + 1;
      i = ident(s);
      const name = sel.slice(s, i);
      if (sel[i] === '(') {
        const e = close(i);
        const inner = sel.slice(i + 1, e);
        i = e + 1;
        if (name === 'where') continue;
        if (['not', 'is', 'has'].includes(name)) {
          const best = args(inner)
            .map((x) => specificity(x.trim()))
            .sort(cmp)
            .pop();
          for (let k = 0; k < 3; k++) n[k] += best[k];
        } else n[1]++;
      } else n[1]++;
    } else if (/[a-z*]/i.test(c)) {
      if (c !== '*') n[2]++;
      i = c === '*' ? i + 1 : ident(i);
    } else i++;
  }
  return n;
}
export const outranks = (x, y) => {
  const a = specificity(x);
  const b = specificity(y);
  return (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) > 0;
};

/** Every rule of the base stylesheets (not the Astral layers): { file, sel, props }. */
let baseCache = null;
export function baseRules() {
  if (baseCache) return baseCache;
  const out = [];
  for (const dir of ['public/css', 'public/css/screens']) {
    for (const f of readdirSync(join(ROOT, dir)).filter((x) => x.endsWith('.css') && !/astral/.test(x))) {
      for (const r of rulesOf(join(dir, f))) out.push({ file: f, sel: r.sel, props: Object.keys(r.decls) });
    }
  }
  baseCache = out;
  return out;
}
/** A selector's last compound and what comes before it; the classes of the compound (outside :not()) and those it excludes. */
export function split(sel) {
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
    tag: /^[a-z][\w-]*/i.exec(bare)?.[0].toLowerCase() || null,
    cls: bare.match(/\.[\w-]+/g) || [],
    not: [...last.matchAll(/:not\(([^)]*)\)/g)].flatMap((m) => m[1].match(/\.[\w-]+/g) || []),
    pseudo: /::?[\w-]/.test(last.replace(/:not\([^)]*\)/g, '')),
  };
}

const PAINT = /^(color|background(-color|-image)?|border(-(top|right|bottom|left))?-color|box-shadow)$/;
const paints = (a, b) =>
  a === b || (/^background/.test(a) && /^background/.test(b)) || (/border.*color/.test(a) && /border.*color/.test(b));
/**
 * The base sheets' variants (a modifier on the same element: .x.is-off, .x--gold) whose paint a generic layer rule overrides
 * without the layer styling that variant in the same context: [] when none. An element is matched by its own class (a state
 * alone — .is-on — is many elements'); a base context naming none of the layer rule's classes is another element.
 */
export function variantCollisions(rules) {
  const layer = rules
    .filter((r) => r.sel.startsWith(G))
    .map((r) => ({ ...r, ...split(r.sel.slice(G.length)), props: Object.keys(r.decls) }));
  const ctxClasses = (c) => c.match(/\.[\w-]+/g) || [];
  const problems = [];
  for (const L of layer.filter((x) => x.cls.length === 1 && !x.pseudo && !/^\.(is|has)-/.test(x.cls[0]))) {
    const [k] = L.cls;
    for (const B of baseRules()) {
      const b = split(B.sel);
      if (b.pseudo || !b.cls.includes(k) || b.cls.length < 2) continue;
      if (b.ctx && L.ctx && !ctxClasses(b.ctx).some((c) => ctxClasses(L.ctx).includes(c))) continue;
      for (const m of b.cls.filter((c) => c !== k && !L.not.includes(c))) {
        for (const p of B.props.filter((q) => PAINT.test(q) && L.props.some((lp) => paints(lp, q)))) {
          const covered = layer.some(
            (X) => X.ctx === L.ctx && X.cls.includes(k) && X.cls.includes(m) && X.props.some((xp) => paints(xp, p)),
          );
          if (!covered)
            problems.push(`${B.file}: ${B.sel} { ${p} } — the layer's ${L.sel.slice(G.length)} overrides it`);
        }
      }
    }
  }
  // A rule that ends in an element (`.st-table td`) outranks the variants the base sheets state on that element in the same
  // context (`.st-table td.st-diff`): the layer must restate each such paint on `ctx tag.class` itself. (A class the markup
  // writes on the element, styled by a bare `.st-t`, is checked in the real page: test/ui/loadout-astral.browser.test.js.)
  for (const L of layer.filter((x) => x.tag && !x.cls.length && !x.pseudo)) {
    for (const B of baseRules()) {
      const b = split(B.sel);
      if (b.pseudo || b.tag !== L.tag || !b.cls.length) continue;
      if (Boolean(b.ctx) !== Boolean(L.ctx) || (b.ctx && !ctxClasses(b.ctx).some((c) => ctxClasses(L.ctx).includes(c))))
        continue;
      for (const m of b.cls.filter((c) => !L.not.includes(c))) {
        for (const p of B.props.filter((q) => PAINT.test(q) && L.props.some((lp) => paints(lp, q)))) {
          const covered = layer.some(
            (X) => X.ctx === L.ctx && X.tag === L.tag && X.cls.includes(m) && X.props.some((xp) => paints(xp, p)),
          );
          if (!covered)
            problems.push(`${B.file}: ${B.sel} { ${p} } — the layer's ${L.sel.slice(G.length)} overrides it`);
        }
      }
    }
  }
  return [...new Set(problems)];
}

/** Every color-mix() outside the @supports gate (a var() declaration cannot fall back to an earlier one): [] when none. */
export function ungatedColorMix(file) {
  const css = strip(read(file));
  const gate = '@supports (color: color-mix(in srgb, red 50%, blue))';
  const open = [];
  const bad = [];
  for (let i = 0; i < css.length; i++) {
    if (css.startsWith(gate, i)) {
      open.push('gate');
      i = css.indexOf('{', i);
      continue;
    }
    if (css[i] === '{') open.push('rule');
    else if (css[i] === '}') open.pop();
    else if (css.startsWith('color-mix(', i) && !open.includes('gate'))
      bad.push(css.slice(Math.max(0, i - 60), i + 30).replace(/\s+/g, ' '));
  }
  return bad;
}
