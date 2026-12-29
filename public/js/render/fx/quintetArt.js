// High-Cloud Quintet. Local coordinates in a transparent 1080 × 608 frame.
// The caller supplies battle time and the five deployed motifs in roster order.
export function createQuintetArt(c) {
  const { sin: S, cos: C, PI: P } = Math,
    T = 2 * P;
  let t, on;
  const clamp = (x) => Math.min(1, Math.max(0, x)),
    smooth = (x) => ((x = clamp(x)), x * x * (3 - 2 * x)),
    fade = (a, b, d = 0.25) => smooth((t - a) / d) * smooth((b - t) / d),
    rnd = (i) => Math.abs(S(16.136 * i + 4) * 334.8) % 1;
  function group(x, y, r, s, a, fn) {
    if (a <= 0) return;
    c.save();
    c.translate(x, y);
    c.rotate(r);
    c.scale(s, s);
    c.globalAlpha *= a;
    fn();
    c.restore();
  }
  function draw(p, f, l, w = 1) {
    if (f) {
      c.fillStyle = f;
      c.fill(p);
    }
    if (l) {
      c.strokeStyle = l;
      c.lineWidth = w;
      c.stroke(p);
    }
  }
  function path(d, ...a) {
    draw(new Path2D(d), ...a);
  }
  function oval(x, y, w, h, ...a) {
    let p = new Path2D();
    p.ellipse(x, y, w, h, 0, 0, T);
    draw(p, ...a);
  }
  function grad(y, z, ...st) {
    let g = c.createLinearGradient(0, y, 0, z);
    st.forEach((k, i) => g.addColorStop(i / (st.length - 1), k));
    return g;
  }
  function glow(x, y, r, col) {
    let g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, col.slice(0, 7) + '00');
    oval(x, y, r, r, g);
  }
  function mirror(fn) {
    fn();
    c.save();
    c.scale(-1, 1);
    fn();
    c.restore();
  }
  const ivory = '#fff5be',
    gold = '#ffd26a',
    cyan = '#9affff';
  function moon() {
    glow(0, 0, 230, '#eceef0bb');
    oval(0, 0, 128, 128, grad(-120, 126, '#ffffff', '#e5e6e8', '#babdc1', '#edeef0'), '#ffffff', 2.6);
    c.save();
    c.clip(new Path2D('M128 0A128 128 0 1 1 -128 0A128 128 0 1 1 128 0'));
    for (let i = 0; i < 155; i++)
      oval(
        rnd(i) * 260 - 130,
        rnd(i + 155) * 260 - 130,
        rnd(i + 3) * 22,
        rnd(i + 3) * 18,
        i % 2 ? '#52555a1c' : '#ffffff3b',
      );
    c.restore();
    oval(0, 0, 135, 135, null, '#f6f7f890');
    oval(0, 0, 139, 139, null, '#e5e6e74d');
  }
  const blades = Array.from({ length: 31 }, (_, i) => {
    const outer = i % 2 === 0,
      a = (i - 15) * 0.107;
    const rx = outer ? 205 : 145,
      ry = rx;
    return {
      a,
      outer,
      x: rx * S(a),
      y: -ry * C(a),
      delay: 0.27 + Math.abs(a) * 0.13 + (outer ? 0.14 : 0),
      launch: 1.55 + (outer ? 0.1 : 0) + 0.075 * rnd(i),
    };
  });
  function swords() {
    for (const { a, outer, x, y, delay, launch } of blades) {
      const h = smooth((t - delay) / 0.24),
        out = smooth((t - launch + 0.04) / 0.13);
      group(x * (0.87 + 0.13 * h), y * (0.87 + 0.13 * h), a, 1, h * (1 - out), () => {
        c.scale(outer ? 0.61 : 0.43, outer ? 0.489 : 0.349);
        path(
          'M0 -122L6 -88L4 -29L16 -23L14 -19L3 -21L2 -6L5 -3L0 3L-5 -3L-2 -6L-3 -21L-14 -19L-16 -23L-4 -29L-6 -88Z',
          grad(-120, 0, '#fffcd0', '#dc5c25', '#ffbb42', '#fff4c0'),
          ivory,
          1.25,
        );
        path('M0 -120L0 -28L-4 -33L-5 -86Z', '#fff7b8');
        path('M-14 -23L0 -32L14 -23L0 -16Z', gold);
        oval(0, -24, 2, 3, '#d8522d');
      });
    }
  }
  function lord() {
    const plate = grad(-85, 145, '#ffe99a', '#c28a27', '#6d3b19', '#180f1c'),
      shine = grad(-100, 130, '#fffccc', '#ffca48', '#974b21');
    // Keys in screen space: forward grip and the projected direction of the shaft.
    // The knife points out of the picture during the sweep, shortening its projection.
    const keys = [
      [0, -129, 55, -0.767, -0.635],
      [0.99, -129, 55, -0.767, -0.635],
      [1.29, -151, 62, -0.955, -0.248],
      [1.49, -181, 73, -0.998, 0],
      [1.575, -177, 74, -0.998, 0],
      [1.69, -127, 78, -0.906, 0],
      [1.76, -60, 80, -0.641, 0],
      [1.815, 17, 81, -0.204, 0],
      [1.85, 78, 81, 0.236, 0],
      [1.905, 143, 80, 0.726, 0],
      [1.96, 177, 77, 0.974, 0],
      [2.016, 197, 75, 0.998, 0],
      [2.105, 197, 75, 0.998, 0],
      [2.225, 185, 77, 0.992, 0],
      [2.4, 151, 81, 0.992, 0],
    ];
    function interpolate(time) {
      const i = keys.findIndex((k) => k[0] > time);
      if (i < 1) return keys[i === 0 ? 0 : keys.length - 1].slice(1);
      const a = keys[i - 1],
        b = keys[i],
        l = keys[Math.max(0, i - 2)],
        r = keys[Math.min(keys.length - 1, i + 1)];
      const dt = b[0] - a[0],
        f = (time - a[0]) / dt;
      return [1, 2, 3, 4].map((j) => {
        const m = (b[j] - a[j]) / dt,
          prev = (a[j] - l[j]) / (a[0] - l[0] || 1),
          next = (r[j] - b[j]) / (r[0] - b[0] || 1);
        const v0 = m * prev > 0 ? (2 * m * prev) / (m + prev) : 0,
          v1 = m * next > 0 ? (2 * m * next) / (m + next) : 0;
        return a[j] + smooth(f) * (b[j] - a[j]) + dt * f * (1 - f) * ((1 - f) * v0 - f * v1);
      });
    }
    // Project both in-plane axes of the rolled weapon. Shaft depth brings
    // the point toward the spectator in the middle without turning the edge upright.
    function sample(time) {
      const [x, y, u, v] = interpolate(time),
        roll = smooth((time - 1.045) / 0.43);
      const z = Math.sqrt(Math.max(0, 1 - u * u - v * v)) * roll;
      const h = v + 0.126 * z * smooth((0.996 - Math.abs(u)) / 0.18);
      const bx = -v * (1 - roll) - z,
        by = u * (1 - 0.6 * roll);
      return [x, y, u, h, 0.85 * bx, 0.85 * by, roll, z];
    }
    const [ax, ay, vx, vy, bx, by, roll, near] = sample(t),
      angle = Math.atan2(vx, -vy),
      span = Math.hypot(vx, vy);
    const up = smooth((t - 0.99) / 0.48),
      push = smooth((t - 1.51) / 0.44),
      extension = smooth((t - 1.68) / 0.305),
      settle = smooth((t - 2.105) / 0.265);
    // The head looks into the cut, then the shoulder drives forward before the hands.
    const turn = smooth((t - 1.475) / 0.46) - 0.145 * settle;
    const yaw = -0.51 * up + 1.54 * turn,
      lean = -10 - 35 * up + 104 * turn - 5 * settle;
    const twist = 0.075 + 0.17 * up - 0.43 * turn;
    const shoulder = (side) =>
      side < 0
        ? [lean - 75 + 14 * up + 51 * turn, 62 - 6 * up - 12 * turn + 6 * settle]
        : [lean + 82 - 18 * up - 87 * turn, 70 + 12 * up + 32 * turn - 6 * settle];
    c.save();
    c.translate(lean, 0);
    c.transform(1 - 0.23 * yaw * yaw, 0, -lean / 189, 1, 0, 0);

    const rim = '#fff5c4';
    const bronze = grad(10, 183, '#eebf50', '#aa7624', '#623815', '#271609');
    // The nimbus sits high behind the narrow crest.
    glow(3, -55, 112, '#ffdb6866');
    oval(4, -55, 60, 60, null, '#edb136', 3.2);
    oval(4, -55, 62, 62, null, '#fff7b7', 0.9);
    c.translate(yaw * 11 - 5 * (1 - turn), 0);
    mirror(() => {
      path('M0 19L36 11L79 33L91 61Q65 93 59 124L52 154L10 186L0 188Z', bronze, rim, 1.7);
      path(
        'M5 63L65 34L55 69L64 86L43 94L32 130L0 158L0 124Z',
        grad(13, 138, '#e6ac39', '#925716', '#482516'),
        gold,
        1.3,
      );
      path('M0 157L33 138L57 107L51 127L68 112L54 150L25 168L11 172L0 188Z', bronze, rim, 1.4);
      path('M2 73L34 55L49 31M2 168L32 148L49 132', null, ivory, 0.9);
    });
    group(-24 + 34 * turn, 89 - 3 * turn, 0, 0.94, 1, () => {
      c.scale(1 - 0.22 * Math.abs(yaw), 1);
      path('M-45 -9L-12 -54L42 -31L32 -8L44 11L16 44L-15 50L-41 28Z', bronze, rim, 1.4);
      oval(0, 0, 34, 38, '#ffbd33', '#ffe585', 2);
      glow(0, -2, 103, '#ffb627f5');
      glow(0, 0, 64, '#ffec65');
      oval(0, 0, 25, 28, grad(-22, 27, '#ffd248', '#fff8a0', '#fffde7'));
      glow(-4, 1, 36, '#ffffe1');
      glow(0, 0, 78, '#ffdd7288');
      oval(0, 1, 20, 22, grad(-21, 23, '#ffdc49', '#fff795', '#fffef2'));
      path('M-29 -3Q-29 27 -5 33Q-23 31 -30 17L-35 12ZM12 -30Q29 -18 29 5L35 -7L31 -20Z', '#fffcd2');
    });
    for (let j = 0; j < 58; j++) {
      const r = rnd(j + 302) * T,
        dist = rnd(j + 421) * 79;
      oval(dist * C(r), 101 + dist * 0.81 * S(r), 0.45 + 0.6 * rnd(j), 0.6 + rnd(j), '#fff4bcbd');
    }
    c.restore();
    for (const side of [-1, 1]) {
      const [x, y] = shoulder(side);
      group(x, y, twist + side * (0.08 - 0.17 * up + 0.16 * push), 1, 1, () => {
        c.scale(side * (1.06 - 0.29 * yaw * side), 0.94 - 0.12 * yaw * side);

        const pauldron = grad(-54, 45, '#ffdf81', '#bf8b2b', '#673a13', '#281512');
        path('M-46 -3Q-35 -38 -12 -45Q6 -50 25 -35L38 -22Q47 -10 44 8L38 29Q35 35 24 34L-10 26Z', pauldron, ivory, 1.5);
        path('M-36 2Q-27 -39 2 -35Q23 -31 37 -17L44 -6L42 7Q27 -7 8 -11Q-11 -16 -21 10Z', pauldron, ivory, 1.4);
        path('M-26 -31Q0 -54 32 -24L16 -31Q-4 -41 -26 -21Z', '#ffdb7680');
        path('M6 -9Q23 -6 42 9L39 19Q20 5 7 6L-3 24Z', pauldron, ivory, 1.35);
        path('M1 10Q16 5 39 21L36 29Q30 36 17 31L1 23Z', pauldron, gold, 1.1);
      });
    }
    c.save();
    c.translate(lean, 0);
    c.rotate(-0.058 * up + 0.14 * push);
    const follow = smooth((t - 1.65) / 0.47);
    c.save();
    c.transform(1 - 0.27 * turn, 0, 0.59 * (follow - turn) + 0.18 * (up - push), 1, 0, 0);

    // Two distinct pennants, a steep near edge and a longer returning sweep.
    const sash = grad(-187, 112, '#fff5ae', '#efc85e', '#b18328', '#794612', '#c7861e');
    path(
      'M-106 120C-85 43 -151 -42 -109 -113Q-94 -143 -57 -164C-115 -103 -90 -57 -81 -2Q-71 46 -99 120Z',
      sash,
      ivory,
      1.45,
    );
    path(
      'M-115 -50L-121 -65L-118 -92L-114 -73M-89 -133L-84 -146L-65 -159L-72 -147M-112 -27L-118 -13L-115 -4L-109 -11',
      sash,
      ivory,
      1.2,
    );
    for (let i = 0; i < 48; i++) {
      const a = rnd(i + 63),
        u = 1 - a;
      const x = i % 2 ? -102 + 13 * S(5 * a + 1.4) : 34 * u * u + 2 * u * a * 206 + 131 * a * a;
      const y = i % 2 ? 67 - a * 184 : 51 * u * u - 2 * u * a * 63 - 148 * a * a;
      oval(x + 12 * (rnd(i + 142) - 0.5), y, 0.6, 1.2, '#fffbd39c');
    }
    path('M-96 88Q-81 36 -92 -14L-103 -67Q-96 -22 -90 17Z', '#ffe7a678');
    path(
      'M30 114L20 57C57 -9 167 -25 151 -114Q146 -153 85 -193Q161 -172 179 -100C200 -13 84 -3 38 65Z',
      sash,
      ivory,
      1.8,
    );
    path(
      'M37 66Q59 22 127 -14Q67 27 42 70L32 107ZM165 -60L181 -80L193 -101Q190 -69 176 -62L179 -69L166 -53Z',
      sash,
      rim,
      1.2,
    );
    path(
      'M90 -189L107 -193L129 -167L111 -173L104 -169L76 -188L100 -180ZM129 -167L127 -155L113 -160L108 -172L99 -174L94 -181ZM150 -156L169 -144L178 -122L165 -129L166 -118L157 -122Z',
      sash,
      rim,
      1.1,
    );
    path(
      'M141 -140L136 -154L144 -150L152 -133ZM153 -120L150 -114L158 -104L163 -117ZM122 -168L138 -163L135 -158Z',
      '#fff6ba',
    );
    for (let i = 0; i < 30; i++) {
      const z = (rnd(i + 17) + t * 0.39) % 1,
        side = i % 2 ? 1 : -1;
      const x = side > 0 ? 155 - 61 * z * z : -108 + 46 * z * z;
      group(
        x + 22 * (rnd(i) - 0.5),
        (side > 0 ? -106 : -73) - 87 * z,
        0.8 - z,
        0.34 + rnd(i + 31) * 0.5,
        S(z * P),
        () => path('M-2 5L-3 -1L2 -7L3 1L2 5Z', i % 3 ? ivory : gold),
      );
    }
    c.restore();
    // Open crest and swept ear guards
    const gaze = -0.29 * up + 1.32 * smooth((t - 1.355) / 0.415) - 0.14 * settle;

    // Reveal the side plane of the helm in the turn.
    group(0, 0, 0, 1, Math.abs(gaze), () => {
      c.scale(gaze < 0 ? -1 : 1, 1);
      path('M10 -73L-23 -63L-46 -28L-36 7L14 44L35 21L22 -46Z', plate, ivory, 2);
      path('M14 -55L-28 -37L-39 -8L-20 11L3 18L-7 -13Z', '#643919', gold, 1.8);
      path('M-6 -44L-36 -30L-46 -14L-22 -20L-11 -13Z', shine, ivory, 1.3);
    });
    c.translate(27 * gaze, 0);
    c.transform(1 - 0.32 * gaze * gaze, 0, -0.057 * gaze, 1, 0, 0);

    c.save();
    c.transform(1, 0, -0.055, 1, 0, 0);
    c.lineJoin = 'round';
    const burnish = grad(-111, 49, '#e4bb51', '#b0832b', '#92621a', '#5d340c', '#9b6215');
    const line = '#fff0a3',
      hot = '#fffdd6';
    // Raised flat-topped crest, rear transverse bar and scrollwork.
    path('M-46 -55H46V-51H-46Z', burnish, gold, 0.8);
    mirror(() => {
      path(
        'M9 -40L15 -49Q23 -52 18 -63Q16 -69 26 -73Q23 -64 30 -59L26 -54L35 -44Q28 -47 23 -42L19 -28Z',
        burnish,
        line,
        1.1,
      );
      path('M19 -47L24 -54L22 -61L29 -56L26 -53L30 -49L25 -51Z', '#ffe68f');
      path('M8 -49L10 -29L26 -39L31 -28L45 -39L37 -3L26 14L25 29L6 46L0 44L0 -44Z', burnish, hot, 1.45);
      path('M27 -28L23 -13L34 -19L28 -5L33 -8L27 6L23 13L19 30L10 37', null, line, 1.2);
      path('M26 -11L41 -33L38 -15L33 -9L31 2L26 8L30 -6Z', '#fadc7a');
    });
    path(
      'M-6 -108H6L6 -100L10 -91L7 -81L8 -58L13 -42L20 -33L20 -23L11 -14L0 -7L-11 -14L-20 -23L-20 -33L-13 -42L-8 -58L-7 -81L-10 -91L-6 -100Z',
      burnish,
      line,
      1.4,
    );
    path(
      'M-3 -104L-3 -93L-6 -88L-4 -77L-4 -57L-8 -42L-15 -31L-12 -23L0 -14L11 -23L14 -33L7 -48L4 -68L4 -87L7 -92L4 -98',
      null,
      line,
      1.0,
    );
    path(
      'M0 -105L2 -94L0 -79L3 -69L0 -54L5 -40L3 -32L6 -26L0 -20L-4 -27L-2 -33L-5 -39L0 -52L-2 -72Z',
      '#9a6a22',
      line,
      0.85,
    );
    path('M0 -48L3 -38L0 -34L-3 -38Z', hot);
    mirror(() => {
      path('M0 -4L15 -18L22 -24L27 -37L29 -25L22 -8L13 -1L0 13Z', burnish, hot, 1.5);
      path('M0 12L10 4L21 -6L23 3L16 13L14 29L0 47Z', '#714311', line, 1.2);
      path('M2 15L7 11L18 4L11 15L10 26L2 40Z', '#42260c');
      path('M1 14L6 10L20 1L15 8L6 13L3 20Z', hot);
      path('M7 17L8 26L0 42M20 9L17 26L8 36M29 -20L24 -9L17 -3', null, line, 1.1);
      glow(9, 10, 12, '#ffdf6ba0');
    });
    path('M0 12L4 17L0 36L-4 17Z', burnish, line, 0.9);
    glow(0, -39, 79, '#ffc74c48');
    group(0, -19, 0, 1, 0.68, () => {
      for (let i = 0; i < 22; i++) {
        const x = (rnd(i + 33) - 0.5) * 44,
          y = (rnd(i + 86) - 0.5) * 51;
        oval(x, y, 0.25 + 0.51 * rnd(i + 96), 0.42 + 0.47 * rnd(i), '#fff6be');
      }
    });
    c.restore();
    c.restore();
    // Long single-edged blade. Both hands stay on the shaft throughout the cut.
    function segment(x, y, X, Y, w, h, fore) {
      const length = Math.hypot(Y - y, X - x);
      group(x, y, Math.atan2(Y - y, X - x), 1, 1, () => {
        c.scale(length / 100, fore ? 0.9 : 0.89);
        const steel = grad(-w, w, '#ffcd5b', '#7c4b15', '#311b0e', '#59340e');
        path(
          'M-3 ' + -w + 'Q42 ' + (-w - 5) + ' 102 ' + -h + 'L102 ' + h + 'Q52 ' + (w + 5) + ' -3 ' + w + 'Z',
          steel,
          gold,
          1.6,
        );
        path('M0 ' + (-w + 4) + 'Q42 -10 89 ' + (-h + 3) + 'Q37 0 0 ' + (-w + 4), fore ? '#ce9133' : shine);
        if (fore)
          path(
            'M1 -13L27 -16L60 -9L82 -13L74 -5L64 2L72 9L41 12L15 20L32 2Z',
            grad(-17, 18, '#976119', '#45240c', '#2f190f'),
            ivory,
            1.25,
          );
        if (fore) {
          for (const k of [62, 78]) path('M' + k + ' -19q10 18 0 38', null, ivory, 2);
        }
      });
    }
    for (const side of [1, -1]) {
      const lead = side === -1,
        d = lead ? 0 : 99,
        X = ax - vx * d,
        Y = ay - vy * d;
      const straighten = extension * (1 - 0.65 * settle);
      const [sx, sy] = shoulder(side);
      // Blend each elbow onto the shoulder-to-grip line at impact, keeping the grips on the same sides throughout.
      const bentX = lead ? -153 - 32 * up + 236 * push : 74 - 106 * up + 105 * push;
      const bentY = lead ? 123 - 15 * up + 43 * push : 139 - 14 * up + 48 * push - 27 * extension;
      const elbowX = bentX + (sx + (X - sx) * 0.51 - bentX) * straighten;
      const elbowY = bentY + (sy + (Y - sy) * 0.51 - bentY) * straighten;
      oval(sx, sy, 26, 26, plate, gold, 1.5);
      segment(sx, sy, elbowX, elbowY, 26, 21, false);
      group(sx, sy, Math.atan2(elbowY - sy, elbowX - sx), 0.93, 1, () => {
        path(
          'M-5 -28 Q16 -31 22 -16 Q11 0 22 16 Q9 34 -8 27 Q-33 16 -31 -4 Q-27 -22 -5 -28Z',
          grad(-28, 28, '#ffe8a5', '#aa671d', '#49230c'),
          gold,
          1.6,
        );
        path('M-21 1Q-9 -17 12 -10Q-2 -5 -9 12Z', shine);
        if (!lead) {
          path(
            'M-14 24Q-44 11 -36 -12Q-31 -37 -10 -35L12 -29L29 -20L14 -13L10 1L23 13L-2 15Z',
            grad(-34, 25, '#ffe07b', '#a17021', '#58300d'),
            ivory,
            1.5,
          );
          path(
            'M-24 25Q-45 3 -24 -17Q-17 -25 -7 -23L17 -18L12 -14L-8 -16Q-23 -16 -24 1L-17 17Z',
            '#8a5718',
            ivory,
            1.3,
          );
          path('M-22 8Q-30 -9 -11 -13L7 -10L4 0L12 9L-7 6L-16 16Z', grad(-12, 16, '#daaa33', '#643914'), gold, 1.2);
          path('M-8 3L20 5L34 21L14 15L-4 16L-13 10Z', '#5b3610', ivory, 1.15);
          path('M-8 -31Q-26 -31 -34 -14Q-30 -34 -8 -31Z', ivory);
        }
      });
      oval(elbowX, elbowY, 19, 19, plate, gold, 1.5);
      segment(elbowX, elbowY, X, Y, 20, 14, true);
      group(elbowX, elbowY, Math.atan2(Y - elbowY, X - elbowX), 0.87, 1, () => {
        path(
          'M-20 -12L-7 -23L17 -20Q8 0 17 20L-7 23L-20 12L-26 0Z',
          grad(-23, 23, '#ffe58c', '#854818', '#442313'),
          gold,
          1.6,
        );
        path('M9 -19L-3 -15L-18 0L-3 15L9 19M12 -15L2 0L12 15', null, ivory, 1.3);
      });
      if (lead)
        group(sx, sy, twist - 0.15, 1, 1, () => {
          c.scale(0.87 + 0.36 * turn, 0.83 + 0.21 * turn);
          const cap = grad(-38, 28, '#ffdf84', '#a97321', '#4a290f', '#30190e');
          path(
            'M-38 16Q-45 -7 -31 -25Q-15 -42 6 -35Q27 -28 29 -8L27 11Q20 18 10 18L-19 24Q-32 26 -38 16Z',
            cap,
            ivory,
            1.6,
          );
          path('M-40 -3Q-36 -26 -15 -29Q4 -31 25 -15L28 -6Q8 -20 -10 -18Q-27 -16 -39 3Z', cap, ivory, 1.25);
          path('M-38 10Q-21 -8 -9 -8Q6 -8 26 4L24 12Q4 0 -9 1Q-23 2 -35 17Z', cap, gold, 1.4);
          path('M-29 -23Q-11 -40 10 -31Q-8 -34 -29 -23Z', ivory);
        });
    }

    // Stagger the pulse along the bracer and the blade collar.
    group(0, 0, 0, 1, fade(1.22, 1.82, 0.21), () => {
      const [x, y] = shoulder(-1);
      const k = clamp((t - 1.28) / 0.43);
      glow(x, y, 96, '#ffb83499');
      for (const sign of [-1, 1]) {
        let d = 'M' + (x + 36) + ' ' + (y + 23);
        for (let i = 1; i <= 16; i++) {
          const u = i / 16,
            offset = sign * S(u * P) * (28 + 10 * rnd(i + Math.floor(t * 18)));
          d += 'L' + (x + 36 + (ax + 58 * vx - x - 36) * u) + ' ' + (y + 23 + (ay + 58 * vy - y - 23) * u + offset);
        }
        path(d, null, '#ffaf2566', 7);
        path(d, null, '#fff599', 1.4);
      }
      glow(ax + 58 * vx, ay + 58 * vy, 64 * k, '#fff576ce');
    });
    // The edge and trail use the same grip, foreshortening and blade tip.
    function edge(time, r) {
      const [x, y, u, v, a, b] = sample(time);
      return [x + r * (239 * u + 21 * a), y + r * (239 * v + 21 * b)];
    }
    if (t > 1.51 && t < 2.24) {
      const pts = [],
        inner = [],
        rim = [],
        smoke = [];
      for (let j = 0; j <= 48; j++) {
        const f = j / 48,
          head = Math.min(2.016, t),
          dt = head - Math.min(0.278, Math.max(0, head - 1.575)) * (1 - f),
          [x, y] = edge(dt, 1);
        const a = Math.pow(Math.max(0, S(P * f)), 0.83) * (0.5 + smooth((t - 1.62) / 0.19) * 0.65);
        pts.push([x, y]);
        inner.unshift([x - 17 * a, y - 62 * a]);
        rim.unshift([x - 7 * a, y - 13 * a]);
        smoke.unshift([x - 22 * a, y + 18 * a]);
      }
      const strip = (q) =>
        'M' +
        pts
          .concat(q)
          .map((p) => p.join(' '))
          .join('L') +
        'Z';
      group(0, 0, 0, 1, fade(1.58, 2.13, 0.14) * 0.8, () => {
        path(strip(inner), grad(3, 102, '#e4901600', '#ffa72888', '#ffe480ed'));
        path(strip(smoke), '#ffae343f');
        for (let i = 0; i < 30; i++) {
          const q = (rnd(i) + 2.3 * t) % 1,
            [x, y] = pts[Math.floor(q * 48)];
          group(x, y + (rnd(i + 34) - 0.53) * 116, -0.04, 0.25 + 0.82 * rnd(i + 8), S(q * P) * 0.85, () => {
            path('M-67 0L-4 -1.6L9 0L-2 1Z', i % 3 ? ivory : '#ffad33');
          });
        }
        path(strip(rim), '#ffffdf');
        const [px, py] = edge(Math.min(t, 2.016), 1);
        group(px, py, 0, 1, fade(1.64, 2.14, 0.16), () => {
          c.scale(1, 0.29);
          glow(0, 0, 174, '#ffbc27df');
          glow(0, 0, 91, '#fff8ac');
          path('M-170 0L-27 -5L0 -8L78 0L-2 8Z', '#ffffe9');
        });
        for (const i of [0, 1, 2]) {
          const p = pts.map(([x, y], j) => [x, y + (i === 0 ? -1 : 1) * (8 + i * 6) * S((P * j) / 48)]);
          path('M' + p.map((v) => v.join(' ')).join('L'), null, i === 1 ? '#ffa739' : '#fff7be', i === 1 ? 3 : 1.35);
        }
      });
    }
    group(ax, ay, 0, 1, 1, () => {
      c.save();
      c.rotate(angle);
      c.scale(1, span);
      path('M-7 135V-36H7V135L0 146Z', '#9a5913', gold, 2);
      path('M-3 133V-36', null, ivory, 2.4);
      path('M3 133V-36', null, '#f1a12e', 2);
      for (const y of [25, 73, 127]) path('M-8 ' + y + 'h16v5H-8Z', shine, ivory);
      c.restore();
      const blade = () => {
        c.save();
        c.transform(bx, by, -vx, -vy, 0, 0);
        const steel = grad(-239, -78, '#fffbc1', '#ffc62e', '#bd7010', '#723506');
        // Outward convex cutting edge and recessed spine.
        path('M21 -239Q-38 -190 -32 -125Q-32 -105 -22 -80L14 -83Q24 -102 12 -128Q-1 -167 21 -239Z', steel, ivory, 2);
        path('M21 -239Q-40 -184 -32 -122L-24 -97Q-24 -178 21 -239Z', '#ffffd9');
        path('M17 -231Q-11 -185 -8 -134Q-1 -145 5 -152Q0 -177 17 -231Z', '#92500e');
        path('M-18 -126Q-16 -167 4 -200L-4 -174L-3 -154Z', '#ffe881');
        path('M-18 -144L-14 -136L-5 -131L-15 -130L-21 -120L-20 -131L-28 -136L-20 -136Z', ivory);
        path(
          'M-24 -74Q-37 -89 -36 -118Q-19 -93 -7 -117Q8 -103 19 -131Q27 -113 19 -98L38 -105Q30 -77 13 -73L0 -82Z',
          steel,
          gold,
          2,
        );
        path('M-28 -98Q-16 -87 -7 -109Q7 -94 17 -116Q14 -92 3 -88L24 -94L10 -80Z', shine, ivory, 1.3);
        // Ring has no filled disc; the shaft terminates at the lower ferrule.
        oval(0, -58, 27, 25, null, '#67320a', 12);
        oval(0, -58, 27, 25, null, grad(-84, -33, '#fff697', '#ce7d11', '#ffda55'), 9);
        oval(0, -58, 32, 30, null, ivory, 1.8);
        oval(0, -58, 22, 20, null, '#fff6bd', 2.1);
        mirror(() => {
          path('M18 -78L38 -68L32 -49L24 -42L27 -61Z', steel, gold, 1.5);
          path('M12 -39L26 -45L13 -26L0 -23L0 -31Z', shine, ivory, 1.3);
        });
        path('M-14 -30L0 -35L14 -30L9 -23H-9Z', steel, ivory, 1.3);
        path('M0 -100L7 -85L0 -78L-7 -85Z', ivory, gold);
        glow(-7, -95, 65, '#ffcb4545');
        c.restore();
      };
      // Show the thickness of the spine and ferrule as the blade rolls flat.
      const drawBlade = () => {
        if (roll > 0) {
          c.save();
          c.translate(0, 3.3 * roll);
          c.transform(bx, by, -vx, -vy, 0, 0);
          path('M21 -239Q-38 -190 -32 -125L-22 -80L14 -83Q24 -102 12 -128Q-1 -167 21 -239Z', '#9c5813', gold, 1.8);
          oval(0, -58, 27, 25, null, '#b6731e', 11);
          c.restore();
        }
        blade();
        if (roll > 0.05) {
          c.save();
          c.transform(bx, by, -vx, -vy, 0, 0);
          path('M21 -239Q-38 -190 -32 -125Q-32 -105 -22 -80L-17 -88Q-44 -176 21 -239Z', '#ffffdb', ivory, 2);
          c.restore();
        }
      };
      // Both palms follow the shaft. Local +Y points toward the butt of the weapon.
      for (const dy of [99, 0])
        group(-dy * vx, -dy * vy, angle, dy ? 1 - 0.15 * near : 1 + 0.08 * near, 1, () => {
          if (dy) c.scale(-1, 1);
          const depth = 1 - span;
          oval(0, 0, 18, 16 + 3 * span, '#331c0c', gold, 1.4);
          // From little finger to index. Each segment curls around the handle.
          for (let i = 3; i >= 0; i--) {
            const f = i - 1.5,
              sy = f * 9 * span;
            group(0, sy, 0, i === 3 ? 0.88 : 1, 1, () => {
              c.scale(1, 1 + depth * 0.48);
              path(
                'M-16 4L-19 -1L-15 -6L-3 -8L11 -6L17 -2L16 4L10 5L3 2L-9 3Z',
                grad(-8, 5, '#9c671f', '#59340e', '#29170c'),
                ivory,
                1.35,
              );
              path('M-16 -4L-4 -6L10 -4L14 -2L3 -3L-8 -3Z', '#fbd67a9c');
            });
          }
          path(
            'M-15 11L-22 6L-23 -6L-17 -14L-11 -15L-7 -10L-14 -3L-12 3Z',
            grad(-16, 10, '#db9631', '#714109', '#392010'),
            gold,
            1.3,
          );
          group(0, -17 * span, 0, 1, 1, () => {
            path('M-19 5L-17 -2L-8 -6L5 -3L10 2L7 7L-4 3L-11 7Z', '#986121', ivory, 1.2);
            path('M-9 -5L-6 1L5 4', null, gold, 1.2);
          });
          if (depth > 0.05) oval(0, -17 * span, 7, 7 * depth, '#b3782b', gold, 1.1);
        });
      drawBlade();
    });
  }

  function dragon(front) {
    const u = smooth((t - 0.15) / 0.67),
      lift = smooth((t - 0.77) / 0.82),
      dive = smooth((t - 1.65) / 0.39);
    const end = 3.35 + 1.65 * u + 5 * lift + 3 * dive,
      tail = -1.8 + 1.8 * u + 5 * smooth((t - 0.91) / 0.83) + 8 * smooth((t - 1.66) / 0.61);
    const blue = grad(-30, 32, '#e9ffff', '#319eab', '#11597d', '#091e44');
    const pts = [
      [-40, 177],
      [-240, 133],
      [-253, 32],
      [-117, -7],
      [89, -35],
      [250, 22],
      [169, 101],
      [-31, 105],
      [-212, 33],
      [-174, -105],
      [-15, -152],
      [117, -101],
      [246, -5],
      [366, 113],
      [420, 190],
    ];
    function point(q) {
      const i = Math.min(12, Math.floor(q)),
        v = q - i;
      const spline = (k) => {
        let a = pts[Math.max(0, i - 1)][k],
          b = pts[i][k],
          d = pts[i + 1][k],
          e = pts[i + 2][k];
        return b + 0.5 * v * (d - a + v * (2 * a - 5 * b + 4 * d - e + v * (3 * (b - d) + e - a)));
      };
      const raise = lift * smooth((q - 1) / 3) * (1 - smooth((q - 4) / 2));
      return [
        spline(0) - raise * 16,
        spline(1) - raise * 22 + 11 * S(q * 2.4 - 5 * t) * (1 - smooth((q - 4) / 3)),
        0.96 + 0.045 * S(Math.min(q, 5) * 1.3 + 1) + 0.05 * smooth((q - 4) / 2),
        q < 1.45 || q > 4.72,
      ];
    }
    let prev;
    for (let j = 0; j <= 150; j++) {
      const f = j / 150,
        q = tail + (end - tail) * f;
      if (q < 0) continue;
      const [x, y, z, near] = point(q),
        [xx, yy] = point(q + 0.01);
      if (near !== front) continue;
      const w =
        (0.035 + 0.61 * smooth(f / 0.31) + 0.06 * smooth((f - 0.8) / 0.2)) * z * (1 - 0.76 * smooth((t - 1.98) / 0.27));
      if (prev && q - prev.q < 0.1) {
        const dx = x - prev.x,
          dy = y - prev.y;
        group(prev.x, prev.y, Math.atan2(dy, dx), 1, 1, () => {
          c.fillStyle = grad(-25 * w, 25 * w, '#a4f6f7', '#319eab', '#15547a');
          c.fillRect(-0.5, -22 * w, Math.hypot(dx, dy) + 1, 44 * w);
        });
      }
      prev = { q, x, y };
      group(x, y, Math.atan2(yy - y, xx - x), w, 1, () => {
        oval(0, 0, 22, 25, blue);
        path('M-5 -23Q6 -26 12 -16M6 22Q0 27 -11 22', null, cyan, 2);
      });
    }
    // Register scales by distance from the head, independent of spline sampling.
    const spine = [];
    let length = 0;
    for (let j = 150; j >= 0; j--) {
      const f = j / 150,
        q = tail + (end - tail) * f;
      if (q < 0) break;
      const [x, y, z, near] = point(q);
      const last = spine[spine.length - 1];
      if (last) length += Math.hypot(last.x - x, last.y - y);
      const w =
        (0.035 + 0.61 * smooth(f / 0.31) + 0.06 * smooth((f - 0.8) / 0.2)) * z * (1 - 0.76 * smooth((t - 1.98) / 0.27));
      spine.push({ x, y, near, w, length });
    }
    let i = 1;
    const plates = [];
    for (let distance = 12; distance < length;) {
      while (i < spine.length - 1 && spine[i].length < distance) i++;
      const a = spine[i - 1],
        b = spine[i],
        k = (distance - a.length) / (b.length - a.length || 1);
      const w = a.w + (b.w - a.w) * k;
      plates.push({
        x: a.x + (b.x - a.x) * k,
        y: a.y + (b.y - a.y) * k,
        angle: Math.atan2(a.y - b.y, a.x - b.x),
        near: a.near,
        w,
      });
      distance += Math.max(6, 21 * w);
    }
    for (let j = plates.length - 1; j >= 0; j--) {
      const { x, y, angle, near, w } = plates[j];
      if (near !== front || w < 0.16) continue;
      group(x, y, angle, w, 1, () => {
        const shine = 0.5 + 0.5 * C(j * 0.54 + t * 8);
        if (j % 3 === 0) {
          group(0, -15, 0.08 * S(j + t * 6), 1, 1, () => {
            path(
              'M10 -2C-1 -22 -19 -9 -39 -29Q-32 -10 -18 -5L-29 -6Q-14 5 8 2Z',
              grad(-25, 3, '#c6fffc', '#47c7cf', '#116381'),
              cyan,
              1.25,
            );
            path('M-36 -26Q-22 -7 3 -4Q-14 -4 -21 -7Z', '#dbffffae');
          });
        }
        path('M13 -15Q2 -11 -9 -17L-1 -8Q-7 -3 -15 -2L-8 3Q-4 11 12 14L5 6L14 -3Z', '#123e684f');
        path('M9 -15Q-1 -13 -10 -17Q-6 -9 2 -8L-12 -2Q-6 5 3 6L-5 10Q2 16 10 14', null, '#a3fffb99', 1.25);
        path('M7 -8Q4 -4 -5 -2L7 1L13 -4Z', '#69e6e759');
        path('M8 15Q1 21 -12 17L-6 23Q5 25 13 19Z', '#6eced8aa', cyan, 0.9);
        group(0, 0, 0, 1, 0.22 + 0.73 * shine, () => {
          path('M-13 -15Q-1 -21 13 -14L2 -14L-2 -11Z', '#e3ffff');
          path('M-6 -2L2 -4L-2 -1Z', '#eeffff');
        });
      });
    }
    const [x, y, z, near] = point(end);
    if (near !== front || t > 2.07) return;
    group(x, y, 0, 0.7425 * z * (1 + 0.035 * dive), 1 - smooth((t - 1.96) / 0.11), () => headAt(t));
  }
  // Independent neck articulation in degrees: yaw, pitch (positive down), roll, jaw.
  const skullKeys = [
    [0, 23, 7, -12, 0],
    [0.36, 34, -9, -15, 0],
    [0.57, 22, 13, -8, 0.04],
    [0.76, 1, 1, 4, 0],
    [0.89, -29, 12, 10, 0.06],
    [1.05, -48, 7, 18, 0.18],
    // The neck reaches its leftmost point at 1.263 s. Lead it by one frame.
    [1.145, -45, -5, 15, 0.14],
    [1.2, -29, -12, 9, 0.1],
    [1.245, 0, -18, 0, 0.08],
    [1.315, 30, -19, -11, 0.06],
    [1.405, 42, -17, -18, 0.09],
    [1.55, 35, -8, -17, 0.06],
    [1.65, 31, -19, -8, 0.48],
    [1.745, 40, 6, -21, 0.8],
    [1.86, 46, 18, -20, 0.36],
    [2.02, 25, 30, -8, 0.05],
    [2.12, 16, 27, -4, 0],
  ];
  function headPose(time) {
    const k = skullKeys,
      i = k.findIndex((p) => p[0] > time);
    if (i <= 0) return k[i === 0 ? 0 : k.length - 1].slice(1);
    const a = k[i - 1],
      b = k[i],
      l = k[Math.max(0, i - 2)],
      r = k[Math.min(k.length - 1, i + 1)];
    const dt = b[0] - a[0],
      u = (time - a[0]) / dt;
    return [1, 2, 3, 4].map(
      (j) =>
        a[j] +
        smooth(u) * (b[j] - a[j]) +
        dt * u * (1 - u) * (((1 - u) * (b[j] - l[j])) / (b[0] - l[0]) - (u * (r[j] - a[j])) / (r[0] - a[0])),
    );
  }
  function headAt(time) {
    const [turn, tilt, roll, jaw] = headPose(time);
    const lag = (turn - headPose(time - 0.085)[0]) / 35;
    group(0, 0, (roll * P) / 180, 1, 1, () => drawTideHead((turn * P) / 180, time, (tilt * P) / 180, jaw, lag));
  }
  function drawTideHead(yaw, time, pitch, jaw, lag) {
    c.scale(0.84, 0.81);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    const frost = '#dcffff',
      sea = '#9bebf2';
    const tide = grad(-66, 27, '#c9ffff', '#69dae3', '#2e879e', '#193b59');
    const mane = grad(-16, 60, '#225570', '#55bacb', '#a4f5ef', '#368a9e');
    const silver = grad(-98, -15, '#fff', '#cffaff', '#8bb6cc', '#3b6685');
    const brow = grad(-42, 6, '#f5ffff', '#8fdae8', '#3a7599', '#164260');
    const jade = grad(-28, 53, '#102d47', '#216b89', '#51c8d6', '#b2ffff');
    const look = S(yaw);
    // Each plate is a plane in head-local space z=z0+dx*x+dy*y.
    // Rotate all three basis vectors about the pivot at the back of the skull.
    const sx = S(yaw),
      cx = C(yaw),
      sy = S(pitch),
      cy = C(pitch);
    const project = (x, y, z) => [cx * x + sx * (cy * z - sy * y), cy * y + sy * z];
    const sides = yaw > 0 ? [1, -1] : [-1, 1];
    function surface(side, z0, dx, dy, fn) {
      const [x, y] = project(0, 0, z0),
        [a, b] = project(side, 0, dx),
        [d, e] = project(0, 1, dy);
      c.save();
      c.transform(a, b, d, e, x, y);
      fn(side);
      c.restore();
    }
    function pair(fn) {
      for (const side of [-1, 1]) {
        c.save();
        c.scale(side, 1);
        fn(side);
        c.restore();
      }
    }
    function panels(z0, dx, dy, fn) {
      for (const side of sides) surface(side, z0, dx, dy, fn);
    }
    // A continuous muzzle from the forehead to the nose, over the far eye.
    function hull(points, fill, stroke, w = 1) {
      let p = new Path2D();
      const pts = points.map((v) => project(...v)),
        n = pts.length;
      const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      p.moveTo(...mid(pts[n - 1], pts[0]));
      pts.forEach((v, i) => p.quadraticCurveTo(...v, ...mid(v, pts[(i + 1) % n])));
      p.closePath();
      draw(p, fill, stroke, w);
    }
    glow(0, -15, 87, '#6ae9ff61');
    // Water follows the face, leaving gaps between the jaw and the fins.
    panels(6, -0.32, 0, (side) => {
      group(0, 0, 0.065 * S(time * 6 + side) + 0.13 * lag * side, 1, 1, () => {
        path('M23 -27Q42 -41 47 -59C52 -40 66 -37 58 -19Q68 -23 71 -41C88 -2 55 10 22 9Z', tide, sea, 1.4);
        path('M44 -19Q66 -21 72 -35C76 -22 72 -10 60 -7Q64 -12 65 -15L55 -9Z', '#b5ffff9a');
        path(
          'M17 10Q34 10 47 1Q59 -4 68 0Q57 1 61 10Q65 16 76 14Q67 22 50 20Q56 27 66 25C45 43 28 35 19 26Z',
          mane,
          sea,
          1.05,
        );
        path('M19 19Q43 12 59 3Q45 18 32 19Q47 25 56 20C48 29 32 25 19 19Z', '#b8fcf283');
        path('M15 20Q35 39 51 32C28 50 26 30 12 35Z', '#368fa5', sea, 1);
        path('M9 40C20 33 25 37 38 60C21 47 17 50 7 51L0 45Z', mane, sea, 1.05);
        path('M20 20Q36 13 42 7Q37 15 27 19Q36 20 44 18L35 24Q47 26 56 24C42 32 30 26 20 20Z', '#1d627d80');
        path('M26 29Q40 32 44 30Q35 36 26 29M19 11Q35 11 48 1Q42 10 19 15Z', '#c6fffcc7');
        path('M15 31Q30 32 42 47Q32 40 20 41Q27 44 27 51Q19 45 11 45Z', mane, sea, 1.05);
        path('M14 41Q23 39 32 54Q21 44 15 47Z', '#cdfefab0');
      });
    });
    // A swept crest with separate translucent fins and silver tips.
    surface(1, 22, 0, 0.53, () => {
      path(
        'M-37 -20C-49 -43 -32 -53 -34 -70Q-27 -60 -20 -53C-21 -68 4 -72 8 -88Q6 -70 16 -58Q24 -52 28 -67Q46 -53 35 -20L0 -3Z',
        tide,
        sea,
        1.3,
      );
      path(
        'M-20 -36C-34 -61 -1 -64 8 -88C-3 -62 22 -51 4 -25Q6 -42 -5 -46L-8 -35Q-13 -46 -9 -57Q-22 -50 -20 -36Z',
        grad(-88, -33, '#bbffff', '#42d7db', '#287992'),
        sea,
        1.25,
      );
      path('M-9 -42Q-6 -58 5 -69Q0 -58 9 -50L3 -55L6 -42L-1 -51L-3 -44Z', '#23739596');
      path('M7 -86Q-7 -61 -14 -54Q-9 -55 -7 -60Q-10 -46 -3 -49Q-13 -59 7 -86Z', '#c9ffff8e');
      pair(() => {
        path('M8 -21Q21 -34 12 -55Q25 -47 23 -36Q30 -41 27 -55Q41 -34 25 -22Z', tide, sea, 1.2);
        path('M8 -22Q14 -32 12 -39L15 -35Q19 -45 15 -50Q24 -41 19 -34L28 -40Q25 -29 17 -25Z', '#237d9c');
        path('M15 -27Q25 -29 29 -38Q27 -27 18 -25L14 -19Z', '#96edf5');
      });
    });
    panels(14, 0, 0.39, (side) => {
      group(0, 0, -0.05 * look * side, 1, 1, () => {
        path(
          'M34 -18C44 -43 55 -44 48 -65C43 -81 50 -90 67 -99C52 -82 59 -79 65 -58C70 -41 60 -30 45 -22L39 -16Z',
          silver,
          frost,
          1.5,
        );
        path('M44 -26C65 -44 56 -52 52 -69Q54 -58 53 -53L41 -33Z', '#4a7b9b');
        path('M50 -29Q69 -44 56 -70Q51 -81 66 -98Q54 -80 64 -61Q71 -41 50 -29Z', '#ffffffcf');
        path('M29 -24Q37 -38 30 -56C49 -45 38 -37 44 -32L37 -20Z', silver, sea, 1.15);
        path('M35 -29Q49 -33 57 -46Q52 -32 45 -24L39 -22L42 -29Z', '#83b1cc', frost, 1);
        path('M32 -53Q40 -43 36 -34L40 -31Q43 -44 32 -53Z', '#f4ffff');
        glow(62, -91, 13, '#edffff80');
      });
    });
    surface(1, 12, 0, 0, () => {
      // Cheek plates flare out behind the eyes. Keep the eye and cheek mark separate at game scale.
      path('M0 -34L34 -26L44 -8Q37 8 21 20L12 38H-12L-21 20Q-37 8 -44 -8L-34 -26Z', jade, sea, 1.25);
    });
    panels(33, -0.49, 0.025, () => {
      path(
        'M6 -8C19 -29 43 -11 59 -35Q59 -22 52 -12L58 -17Q54 1 34 5L20 16L10 10Z',
        grad(-27, 9, '#385870', '#071627', '#162f42'),
        frost,
        1.55,
      );
      path('M30 4C46 -4 40 -10 53 -22Q48 -7 47 -6Q53 -10 54 -12Q48 0 30 4Z', '#2b5367', '#b2e0e9', 1.1);
      path('M25 2Q33 -1 39 -14L36 -5L43 -11Q37 -3 25 2Z', silver);
      path('M8 -11Q15 -22 29 -25L23 -20Q47 -22 59 -35Q51 -19 36 -17Q22 -17 12 -9Z', brow, frost, 1.25);
      path('M11 -11Q24 -20 37 -18L26 -15Q33 -14 36 -16L25 -10L10 -6Z', '#0a2134');
      path('M22 -4L35 -13L34 -10L44 -16L39 -10L32 -8L27 -3L25 2L20 2Z', '#65859b');
      path('M10 1L17 5L27 0L22 10L15 13Z', '#842634');
      path('M13 3L17 6L25 2L20 10L16 11Z', '#ed474b');
      path('M15 7L19 9L18 13Z', '#ff9a83');
      path('M9 -4L31 -13Q25 -2 17 1L11 -1Z', '#10617e');
      glow(18, -6, 14, '#23fcffd9');
      path('M10 -4Q20 -8 30 -12Q25 -5 17 -3L14 -2Z', '#65fcff', '#9dffff', 0.9);
      path('M14 -5L24 -9L20 -5L16 -4Z', '#fff');
      oval(17, -5, 1.5, 1.6, '#fff');
      path('M12 14L21 10Q27 9 34 2Q32 9 25 14L19 23L14 20Z', brow, sea, 1);
      path('M21 10L31 5L25 13Z', frost);
    });
    surface(1, 40, 0, 0.52, () => {
      path('M0 -18Q-12 -20 -16 -42Q-11 -32 -6 -31L0 -53L6 -31Q12 -33 16 -42Q11 -21 0 -18Z', tide, sea, 1.1);
      path('M0 -48L2 -37L6 -31L1 -34L0 -28L-3 -33L-6 -31Z', '#2f7394');
      path('M0 -37Q2 -23 13 -26Q7 -23 5 -19L0 -15L-5 -19Q-7 -23 -13 -26Q-2 -23 0 -37Z', brow, frost, 1);
      path('M0 -25L4 -20L0 -17L-4 -20Z', '#ecffff');
    });
    // Project the snout separately from the eye plates so the nose leads the turn.
    const near = sx > 0 ? -1 : 1;
    hull(
      [
        [-21, 6, 19],
        [0, -14, 32],
        [21, 6, 19],
        [17, 32, 28],
        [10, 44, 52],
        [0, 51, 53],
        [-10, 44, 52],
        [-17, 32, 28],
      ],
      jade,
      sea,
      1.25,
    );
    const lower = 9 * jaw;
    hull(
      [
        [-17, 18, 26],
        [17, 18, 26],
        [12, 35 + lower, 62],
        [7, 46 + lower, 58],
        [0, 52 + lower, 55],
        [-7, 46 + lower, 58],
        [-12, 35 + lower, 62],
      ],
      grad(17, 62, '#14445d', '#277d99', '#a1ffff'),
      sea,
      1.2,
    );
    hull(
      [
        [-14, 23, 26],
        [14, 23, 26],
        [13, 33 + lower, 64],
        [0, 42 + lower, 63],
        [-13, 33 + lower, 64],
      ],
      '#0a2943',
    );
    for (const side of sides) {
      hull(
        [
          [20 * side, 10, 21],
          [18 * side, 30, 19],
          [11 * side, 44 + lower, 51],
          [9 * side, 45 + lower, 63],
          [12 * side, 34 + lower, 60],
          [14 * side, 29, 37],
        ],
        jade,
        sea,
        1.1,
      );
    }
    surface(1, 60, 0, 0, () => {
      group(0, lower, 0, 1, 1, () => {
        path('M-13 32Q0 40 13 32L10 45Q0 57 -10 45Z', grad(32, 51, '#25798e', '#72e5ee'), sea, 1.1);
        path('M-9 43Q0 49 9 43Q0 55 -9 43Z', '#c5ffff');
      });
    });
    for (const side of sides) {
      hull(
        [
          [0, -17, 32],
          [10 * side, -3, 28],
          [18 * side, 13, 26],
          [14 * side, 27, 62],
          [0, 30, 65],
          [0, 9, 53],
        ],
        side === near ? jade : '#134960',
        sea,
        1,
      );
      hull(
        [
          [2 * side, -8, 37],
          [9 * side, 7, 36],
          [14 * side, 16, 44],
          [9 * side, 16, 54],
          [3 * side, 7, 50],
        ],
        '#66ccd782',
      );
      hull(
        [
          [9 * side, 8, 28],
          [20 * side, 12, 21],
          [16 * side, 18, 37],
          [10 * side, 13, 39],
        ],
        '#82dae9a0',
      );
      if (jaw > 0.16)
        hull(
          [
            [12 * side, 25, 56],
            [7 * side, 28, 58],
            [10 * side, 37 + 7 * jaw, 58],
          ],
          frost,
        );
    }
    hull(
      [
        [0, -19, 31],
        [9, 1, 34],
        [10, 13, 56],
        [0, 23, 70],
        [-10, 13, 56],
        [-9, 1, 34],
      ],
      jade,
      '#84d6eacc',
      0.95,
    );
    hull(
      [
        [0, -12, 36],
        [4, 5, 45],
        [0, 16, 63],
        [-4, 5, 45],
      ],
      '#a7f6ff48',
    );
    surface(1, 68, 0, 0, () => {
      path(
        'M0 14Q11 10 15 21Q17 31 0 34Q-17 31 -15 21Q-11 10 0 14Z',
        grad(14, 34, '#266587', '#42b6c8', '#a2f4e9'),
        sea,
        1,
      );
      pair(() => {
        path('M4 18Q9 13 11 21L7 22Z', '#0f4259');
        path('M3 17Q8 10 13 21', null, '#bffbff', 1.1);
        path('M0 31Q10 31 15 25L10 26L5 28L0 27Z', frost);
      });
      glow(0, 32, 18, '#7ff8ff5c');
    });
    for (const side of sides) {
      const h = 6 * S(6 * time + side),
        k = 8 * S(4 * time + side);
      const p0 = project(10 * side, 22, 68),
        p1 = project(33 * side, 20, 73),
        p2 = project(55 * side, 38 + h, 53);
      const p3 = project(81 * side, 19 + k, 45),
        p4 = project(99 * side, 6 + k, 42),
        p5 = project(117 * side - 13 * lag, 14 + h, 36);
      const p = new Path2D();
      p.moveTo(...p0);
      p.bezierCurveTo(...p1, ...p2, ...p3);
      p.quadraticCurveTo(...p4, ...p5);
      p.quadraticCurveTo(p4[0], p4[1] + 1, ...p3);
      p.bezierCurveTo(p2[0], p2[1] + 2, p1[0], p1[1] + 2, p0[0], p0[1] + 1.5);
      draw(p, '#ecffff');
    }
  }
  function clouds() {
    for (let i = 0; i < 16; i++) {
      let x = ((i % 8) - 3.5) * 93 + 26 * S(t * 2 + i),
        y =
          145 +
          (on[0]
            ? cut * (26 + 106 * smooth(x / 245) + 24 * smooth((x - 220) / 120)) + 48 * Math.exp((-x * x) / 26000)
            : 0) +
          (i > 7 ? 37 : 0) -
          0.0006 * x * x +
          12 * C(i * 4 + t);
      group(x, y, 0, (0.55 + rnd(i) * 0.66) * (i > 7 ? 0.86 : 1), 1, () => {
        path(
          'M-126 21Q-88 19 -59 -9Q-55 -27 -30 -25C-38 -77 49 -82 48 -29Q83 -37 91 -2Q111 19 141 21Q93 48 16 40Q-71 59 -126 21',
          grad(-63, 47, '#fff1c9', '#dcc4ef', '#796e9a', '#18263c00'),
        );
        path(
          'M-126 21Q-88 19 -59 -9Q-55 -27 -30 -25C-38 -77 49 -82 48 -29C45 3 1 -1 9 -25Q17 -43 31 -26M48 -29Q83 -37 91 -2Q111 19 141 21',
          null,
          '#fff2c8',
          2,
        );
      });
    }
  }
  let wind, cut;
  function tidalStrike() {
    const age = t - 1.975;
    if (age < 0 || age > 0.52) return;
    const f = age / 0.52,
      r = 1 - (1 - f) ** 3;
    group(359, 109, 0, 1, 1 - smooth((f - 0.46) / 0.54), () => {
      glow(0, 0, 122, '#5bf8ffb0');
      for (let j = 0; j < 2; j++) {
        const v = clamp((f - 0.13 * j) * 1.35),
          radius = 135 * (1 - (1 - v) ** 2);
        if (v > 0)
          group(0, 4 + j * 7, -0.09, 1, (1 - v) ** 0.62, () => {
            oval(0, 0, radius, radius * 0.31, '#45cde528', '#77fcff', 4 - 2 * v);
            oval(0, 0, radius * 0.92, radius * 0.26, null, '#e2ffff', 1.5);
          });
      }
      // Swept spray with translucent roots and white crests.
      for (let j = 0; j < 12; j++) {
        const a = j * 2.4 + 0.32,
          dist = 0.54 + 0.65 * rnd(j + 173),
          v = clamp((age - 0.043 * rnd(j + 43)) / 0.42);
        const reach = (1 - (1 - v) ** 3) * dist;
        group(45 * v * C(a), 32 * v * S(a) + 32 * v * v, a + 0.22 * v, reach, 1 - smooth((v - 0.31) / 0.69), () => {
          c.scale(1, 1 - 0.63 * v);
          path(
            'M0 0Q29 -3 49 -22Q46 -16 43 -10C72 -18 78 -6 112 -23Q101 -10 80 -6Q85 -2 94 -2C61 5 48 -7 23 4L0 9Z',
            grad(-23, 9, '#efffff', '#56e7f2', '#168bbebe', '#0e62943a'),
          );
          path('M15 -1Q35 -7 48 -21L44 -10C65 -18 85 -7 112 -23Q101 -12 83 -11Q57 -12 38 -4L41 -12Z', '#edffff');
          path('M32 3Q57 -6 77 -3', null, cyan, 1.7);
        });
      }
      for (let j = 0; j < 46; j++) {
        const a = j * 2.4 + 0.8,
          dist = (54 + 111 * rnd(j + 8)) * r;
        group(dist * C(a), dist * S(a) * 0.8 - 46 * f + 94 * f * f, a, 0.5 + rnd(j + 37), S(f * P), () => {
          oval(0, 0, 2.2 + (1 - f) * 6, 1.8, j % 3 ? '#bdffff' : '#38dfef');
          oval(1, -0.5, 1.4, 0.8, '#ffffff');
        });
      }
      group(0, 0, -0.12, 1, 1 - smooth(f / 0.53), () => {
        glow(0, 0, 91, '#ffffff');
        path('M-89 0L-10 -6L0 -61L7 -6L93 0L6 6L0 58L-8 7Z', '#f6ffff');
      });
    });
  }
  function fx() {
    wind = smooth((t - 1.09) / 0.44);
    cut = smooth((t - 1.64) / 0.31);
    const n = on.filter(Boolean).length;
    group(540, 283, 0, n === 1 ? 1 : 0.6 + 0.08 * n, fade(0, 2.55, 0.31) * 0.9, () => {
      glow(0, 0, 315, on[3] ? '#edeef033' : '#eabb493d');
      const moonStart = 0.02,
        lordStart = on[3] ? moonStart + 0.3 : 0.13;
      if (on[3]) group(0, -8 + 75 * (1 - smooth((t - moonStart) / 0.7)), 0, 1, fade(moonStart, 2.32, 0.44), moon);
      if (on[2]) swords();
      const coil = (front) => {
        if (on[1]) group(0, 0, 0, 0.98, fade(0.15, 2.33, 0.23), () => dragon(front));
      };
      coil(false);
      if (on[0])
        group(
          0,
          27 + 65 * (1 - smooth((t - lordStart) / 0.44)) + 5 * wind - 6 * cut,
          0,
          1,
          smooth((t - lordStart) / 0.42) * smooth((2.47 - t) / 0.24),
          lord,
        );

      if (on[4]) group(0, 30 + 31 * wind, 0, 1, fade(0.04, 2.32, 0.38) * (0.86 - 0.35 * wind), clouds);

      group(205, on[0] ? 124 : 139, on[0] ? 0 : 0.42, 1, fade(1.89, 2.11, 0.095), () => {
        c.scale(1, 0.055);
        glow(0, 0, 391, '#fffccb');
        oval(0, 0, 288, 17, '#fffdeb');
      });
      if (on[0])
        group(394, 109, 0, 1, fade(1.935, 2.245, 0.07), () => {
          const u = clamp((t - 1.935) / 0.31);
          for (let j = 0; j < 22; j++) {
            const dx = rnd(j + 2) * 200 + 42;
            group(u * dx, (rnd(j) - 0.5) * 143 * u, (rnd(j) - 0.5) * 0.74, 0.4 + 0.7 * rnd(j + 24), 1 - u, () => {
              path('M-94 0L-13 -2L6 0L-15 2Z', j % 4 ? ivory : '#ffaa33');
            });
          }
        });
      if (on[2])
        for (let i = 0; i < 31; i++) {
          const { x, y, outer, launch } = blades[i],
            u = clamp((t - launch) / 0.38);
          const dx = 360 + 60 * (rnd(i + 34) - 0.5) - x,
            dy = 130 - y;
          group(
            x + dx * u * u,
            y + dy * u * u,
            Math.atan2(dy, dx),
            outer ? 1 : 0.72,
            Math.min(1, 9 * u, 12 * (1 - u)),
            () => {
              path('M0 0L-115 -3L-179 0L-110 3Z', '#ffad4266');
              path('M0 0L-38 -4L-67 0L-38 4Z', ivory, gold);
              path('M-54 -8v16', null, gold, 3);
            },
          );
        }
      coil(true);
      if (!on[1] || on[0])
        group(on[0] ? 410 : 355, on[0] ? 110 : 183, 0, 1, fade(1.91, 2.49, 0.13), () => {
          const h = smooth((t - 1.91) / 0.54);
          glow(0, 0, 135 * (1 + h), on[1] ? '#ffe6a552' : '#ffc866aa');
          glow(0, 0, 90 * (1 - h), '#fffddf');
          oval(0, 0, 150 * h, 58 * h, null, ivory, 4 * (1 - h));
          for (let i = 0; i < (on[1] ? 18 : 56); i++)
            group(0, 0, i * 2.4, 0.42 + rnd(i), 1 - h, () => {
              path('M' + h * 120 + ' 0h' + 41 * (1 - h), null, i % 3 || !on[1] ? gold : cyan, 2);
            });
        });
      if (on[1]) tidalStrike();
      for (let i = 0; i < 122; i++) {
        let q = (rnd(i) + t * 0.48) % 1,
          x = (rnd(i + 34) - 0.5) * 772,
          y = 196 - q * 405;
        group(x, y, 0.6 + q, 0.55 + rnd(i + 70), S(P * q), () => oval(0, 0, 1.1, 3.4, i % 4 ? ivory : cyan));
      }
    });
  }

  return (time, members) => {
    t = time;
    on = members;
    fx();
  };
}
