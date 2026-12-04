/* Juste à l'œil — définition des épreuves (partagée par le jeu et la régie). */
(function (root) {
  'use strict';

  const W = 900, H = 600, M = 60;
  const TAU = Math.PI * 2;
  const C = {
    plate: '#0F2C4C',
    gridMinor: 'rgba(234,241,247,0.045)',
    gridMajor: 'rgba(234,241,247,0.09)',
    line: '#EAF1F7',
    soft: 'rgba(234,241,247,0.45)',
    user: '#FFD43B',
    truth: '#FF7A90',
    guide: 'rgba(255,122,144,0.75)',
  };

  const rand = (a, b) => a + Math.random() * (b - a);
  const pt = (x, y) => ({ x, y });
  const add = (a, b) => pt(a.x + b.x, a.y + b.y);
  const sub = (a, b) => pt(a.x - b.x, a.y - b.y);
  const mul = (a, k) => pt(a.x * k, a.y * k);
  const lerp = (a, b, t) => pt(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const polar = (o, ang, r) => pt(o.x + Math.cos(ang) * r, o.y + Math.sin(ang) * r);
  const angleOf = (o, p) => Math.atan2(p.y - o.y, p.x - o.x);
  const wrap = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
  const inside = (p, m = M) => p.x >= m && p.x <= W - m && p.y >= m && p.y <= H - m;
  const toDeg = (r) => (r * 180) / Math.PI;
  const toRad = (d) => (d * Math.PI) / 180;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const gauss = () => {
    let u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  };
  const pearson = (xs, ys) => {
    const n = xs.length;
    const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < n; i++) {
      const dx = xs[i] - mx, dy = ys[i] - my;
      sxy += dx * dy; sxx += dx * dx; syy += dy * dy;
    }
    return sxy / Math.sqrt(sxx * syy);
  };

  /* Épreuve corrélation : nuage de points en haut, échelle de 0 à 1 en bas. */
  const PLOT = { x: 250, y: 30, w: 400, h: 400 };
  const SCALE = { x0: 150, x1: 750, y: 505 };
  const scaleX = (v) => SCALE.x0 + v * (SCALE.x1 - SCALE.x0);
  const scaleValue = (p) => clamp((p.x - SCALE.x0) / (SCALE.x1 - SCALE.x0), 0, 1);
  const fmtR = (v) => v.toFixed(2).replace('.', ',');

  /* ---------- primitives de dessin ---------- */
  function segment(ctx, a, b, { color = C.line, width = 2.5, dash = null } = {}) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.restore();
  }
  function dot(ctx, p, r, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  function ring(ctx, p, r, color, width = 2, dash = null) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }
  function tick(ctx, p, ang, len, color = C.line, width = 2.5) {
    const n = ang + Math.PI / 2;
    segment(ctx, polar(p, n, len / 2), polar(p, n, -len / 2), { color, width });
  }
  function arc(ctx, o, r, a0, a1, color, width = 2) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(o.x, o.y, r, a0, a1);
    ctx.stroke();
    ctx.restore();
  }

  function background(ctx) {
    ctx.save();
    ctx.fillStyle = C.plate;
    ctx.fillRect(0, 0, W, H);
    ctx.lineWidth = 1;
    for (let x = 30; x < W; x += 30) {
      ctx.strokeStyle = x % 150 === 0 ? C.gridMajor : C.gridMinor;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 30; y < H; y += 30) {
      ctx.strokeStyle = y % 150 === 0 ? C.gridMajor : C.gridMinor;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.restore();
  }

  /* Épreuve « point » : l'erreur est la distance au point exact. */
  function pointGame(def) {
    return Object.assign({
      unit: 'px',
      error: (s, p) => dist(def.truth(s), p),
      truthPoint: (s) => def.truth(s),
      ideal: (s, p, n) => add(def.truth(s), pt(n.dx, n.dy)),
    }, def);
  }

  /* Épreuve « angle » : on vise une direction depuis un sommet. */
  function angleGame(def) {
    const dirFor = def.dirFor;
    return Object.assign({
      unit: '°',
      minDist: 40,
      tooClose: (s, p) => dist(def.vertex(s), p) < 40,
      error: (s, p) => toDeg(Math.abs(wrap(angleOf(def.vertex(s), p) - dirFor(s, p)))),
      truthPoint: (s, p) => {
        const v = def.vertex(s);
        const r = p ? Math.max(dist(v, p), 140) : 190;
        return polar(v, dirFor(s, p), r);
      },
      ideal: (s, p, n) => {
        const v = def.vertex(s);
        return polar(v, dirFor(s, p) + n.da, Math.max(dist(v, p), 120));
      },
    }, def);
  }

  const ICON = (body) =>
    `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

  const games = [
    pointGame({
      id: 'milieu',
      name: 'Le milieu',
      blurb: 'Coupez un segment en deux parts égales.',
      instruction: 'Cliquez au milieu exact du segment.',
      tol: 30,
      icon: ICON('<path d="M4 22 28 10"/><path d="M16 12v8" stroke-dasharray="2 3"/><circle cx="16" cy="16" r="1.6" fill="currentColor"/>'),
      make() {
        for (;;) {
          const c = pt(rand(260, 640), rand(170, 430));
          const L = rand(320, 640), a = rand(0, Math.PI);
          const A = polar(c, a, L / 2), B = polar(c, a + Math.PI, L / 2);
          if (inside(A) && inside(B)) return { A, B };
        }
      },
      truth: (s) => lerp(s.A, s.B, 0.5),
      draw(ctx, s) {
        const a = angleOf(s.A, s.B);
        segment(ctx, s.A, s.B);
        tick(ctx, s.A, a, 18);
        tick(ctx, s.B, a, 18);
      },
      guides(ctx, s) {
        tick(ctx, lerp(s.A, s.B, 0.5), angleOf(s.A, s.B), 34, C.guide, 2);
      },
    }),

    pointGame({
      id: 'centre',
      name: 'Le centre',
      blurb: 'Trouvez le centre d’un cercle sans compas.',
      instruction: 'Cliquez au centre exact du cercle.',
      tol: 30,
      icon: ICON('<circle cx="16" cy="16" r="11"/><circle cx="16" cy="16" r="1.6" fill="currentColor"/>'),
      make() {
        const r = rand(90, 230);
        return { c: pt(rand(r + 40, W - r - 40), rand(r + 40, H - r - 40)), r };
      },
      truth: (s) => s.c,
      draw(ctx, s) { ring(ctx, s.c, s.r, C.line, 2.5); },
      guides(ctx, s) {
        segment(ctx, pt(s.c.x - s.r, s.c.y), pt(s.c.x + s.r, s.c.y), { color: C.guide, width: 1.5, dash: [6, 6] });
        segment(ctx, pt(s.c.x, s.c.y - s.r), pt(s.c.x, s.c.y + s.r), { color: C.guide, width: 1.5, dash: [6, 6] });
      },
    }),

    pointGame({
      id: 'tiers',
      name: 'Le tiers',
      blurb: 'Placez le point au premier tiers d’un segment.',
      instruction: 'Cliquez au tiers du segment, côté point plein.',
      tol: 30,
      icon: ICON('<path d="M4 16h24"/><circle cx="4" cy="16" r="2.4" fill="currentColor"/><path d="M12.5 12v8"/><path d="M28 12v8"/>'),
      make() {
        for (;;) {
          const c = pt(rand(260, 640), rand(170, 430));
          const L = rand(360, 660), a = rand(0, TAU);
          const A = polar(c, a, L / 2), B = polar(c, a + Math.PI, L / 2);
          if (inside(A) && inside(B)) return { A, B };
        }
      },
      truth: (s) => lerp(s.A, s.B, 1 / 3),
      draw(ctx, s) {
        segment(ctx, s.A, s.B);
        dot(ctx, s.A, 7, C.line);
        tick(ctx, s.B, angleOf(s.A, s.B), 18);
      },
      guides(ctx, s) {
        const a = angleOf(s.A, s.B);
        tick(ctx, lerp(s.A, s.B, 1 / 3), a, 34, C.guide, 2);
        tick(ctx, lerp(s.A, s.B, 2 / 3), a, 22, C.guide, 1.5);
      },
    }),

    pointGame({
      id: 'prolongement',
      name: 'Le prolongement',
      blurb: 'Devinez où une droite ressort d’une zone masquée.',
      instruction: 'Cliquez sur le bord pointillé, là où la droite ressort.',
      tol: 40,
      icon: ICON('<path d="M3 24 11 18"/><rect x="11" y="5" width="10" height="22" rx="1" stroke-dasharray="0"/><circle cx="21" cy="12" r="1.6" fill="currentColor"/>'),
      make() {
        for (;;) {
          const bx1 = rand(300, 430), bx2 = bx1 + rand(200, 330);
          if (bx2 > W - 110) continue;
          const x0 = 60, y0 = rand(110, 490), k = Math.tan(toRad(rand(-32, 32)));
          const y1 = y0 + k * (bx1 - x0), y2 = y0 + k * (bx2 - x0);
          if (y1 < 60 || y1 > H - 60 || y2 < 70 || y2 > H - 70) continue;
          return { x0, y0, k, bx1, bx2 };
        }
      },
      project: (s, p) => pt(s.bx2, clamp(p.y, 8, H - 8)),
      truth: (s) => pt(s.bx2, s.y0 + s.k * (s.bx2 - s.x0)),
      error: (s, p) => Math.abs(p.y - (s.y0 + s.k * (s.bx2 - s.x0))),
      // Seul l'axe vertical compte ici : on reporte toute l'amplitude de l'écart sur y.
      ideal: (s, p, n) => pt(s.bx2, s.y0 + s.k * (s.bx2 - s.x0) + Math.sign(n.dy || 1) * Math.hypot(n.dx, n.dy)),
      draw(ctx, s) {
        ctx.save();
        ctx.fillStyle = '#0A2038';
        ctx.fillRect(s.bx1, 0, s.bx2 - s.bx1, H);
        ctx.beginPath();
        ctx.rect(s.bx1, 0, s.bx2 - s.bx1, H);
        ctx.clip();
        ctx.strokeStyle = 'rgba(234,241,247,0.06)';
        ctx.lineWidth = 1;
        for (let x = s.bx1 - H; x < s.bx2; x += 14) {
          ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x + H, 0); ctx.stroke();
        }
        ctx.restore();
        segment(ctx, pt(s.bx1, 0), pt(s.bx1, H), { color: C.soft, width: 1 });
        segment(ctx, pt(s.bx2, 0), pt(s.bx2, H), { color: C.line, width: 1.5, dash: [5, 7] });
        segment(ctx, pt(s.x0, s.y0), pt(s.bx1, s.y0 + s.k * (s.bx1 - s.x0)));
        dot(ctx, pt(s.x0, s.y0), 4, C.line);
      },
      guides(ctx, s) {
        const a = pt(s.bx1, s.y0 + s.k * (s.bx1 - s.x0));
        const b = pt(s.bx2 + 40, s.y0 + s.k * (s.bx2 + 40 - s.x0));
        segment(ctx, a, b, { color: C.guide, width: 2, dash: [8, 6] });
      },
    }),

    angleGame({
      id: 'equerre',
      name: 'L’équerre',
      blurb: 'Tracez un angle droit parfait depuis un pivot.',
      instruction: 'Cliquez pour former un angle droit avec le segment.',
      tol: 10,
      icon: ICON('<path d="M8 26V6"/><path d="M8 26h18"/><path d="M8 21h5v5"/>'),
      make() {
        for (;;) {
          const P = pt(rand(330, 570), rand(230, 370));
          const a = rand(0, TAU), L = rand(200, 260);
          const A = polar(P, a, L);
          if (inside(A)) return { P, A, a };
        }
      },
      vertex: (s) => s.P,
      dirFor(s, p) {
        const c1 = s.a + Math.PI / 2, c2 = s.a - Math.PI / 2;
        if (!p) return c1;
        const q = angleOf(s.P, p);
        return Math.abs(wrap(q - c1)) <= Math.abs(wrap(q - c2)) ? c1 : c2;
      },
      draw(ctx, s) {
        segment(ctx, s.P, s.A);
        dot(ctx, s.P, 5, C.line);
        ring(ctx, s.P, 11, C.soft, 1.5);
      },
      guides(ctx, s, p) {
        const dirs = p ? [this.dirFor(s, p)] : [s.a + Math.PI / 2, s.a - Math.PI / 2];
        for (const d of dirs) {
          segment(ctx, s.P, polar(s.P, d, 300), { color: C.guide, width: 2, dash: [8, 6] });
          const u = polar(s.P, s.a, 22), v = polar(s.P, d, 22);
          ctx.save();
          ctx.strokeStyle = C.guide; ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(u.x, u.y);
          const w = add(u, sub(v, s.P));
          ctx.lineTo(w.x, w.y); ctx.lineTo(v.x, v.y);
          ctx.stroke();
          ctx.restore();
        }
      },
    }),

    angleGame({
      id: 'bissectrice',
      name: 'La bissectrice',
      blurb: 'Partagez un angle en deux moitiés égales.',
      instruction: 'Cliquez sur la droite qui coupe l’angle en deux.',
      tol: 10,
      icon: ICON('<path d="M5 26 27 26"/><path d="M5 26 22 8"/><path d="M5 26 27 16" stroke-dasharray="2 3"/>'),
      make() {
        for (;;) {
          const V = pt(rand(250, 650), rand(180, 420));
          const a1 = rand(0, TAU), span = toRad(rand(35, 150)), L = rand(230, 300);
          const A = polar(V, a1, L), B = polar(V, a1 + span, L);
          if (inside(A) && inside(B)) return { V, A, B, a1, span };
        }
      },
      vertex: (s) => s.V,
      dirFor: (s) => s.a1 + s.span / 2,
      draw(ctx, s) {
        segment(ctx, s.V, s.A);
        segment(ctx, s.V, s.B);
        dot(ctx, s.V, 4, C.line);
      },
      guides(ctx, s) {
        const b = s.a1 + s.span / 2;
        segment(ctx, s.V, polar(s.V, b, 320), { color: C.guide, width: 2, dash: [8, 6] });
        arc(ctx, s.V, 46, s.a1, b, C.guide, 1.5);
        arc(ctx, s.V, 52, b, s.a1 + s.span, C.guide, 1.5);
      },
    }),

    pointGame({
      id: 'gravite',
      name: 'Le centre de gravité',
      blurb: 'Trouvez le point d’équilibre d’un triangle.',
      instruction: 'Cliquez au centre de gravité du triangle.',
      tol: 35,
      icon: ICON('<path d="M16 5 28 26H4Z"/><circle cx="16" cy="19" r="1.6" fill="currentColor"/>'),
      make() {
        for (;;) {
          const A = pt(rand(M + 20, W - M - 20), rand(M + 20, H - M - 20));
          const B = pt(rand(M + 20, W - M - 20), rand(M + 20, H - M - 20));
          const Cc = pt(rand(M + 20, W - M - 20), rand(M + 20, H - M - 20));
          const area = Math.abs((B.x - A.x) * (Cc.y - A.y) - (Cc.x - A.x) * (B.y - A.y)) / 2;
          if (Math.min(dist(A, B), dist(B, Cc), dist(Cc, A)) > 230 && area > 40000) return { A, B, C: Cc };
        }
      },
      truth: (s) => pt((s.A.x + s.B.x + s.C.x) / 3, (s.A.y + s.B.y + s.C.y) / 3),
      draw(ctx, s) {
        ctx.save();
        ctx.strokeStyle = C.line; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(s.A.x, s.A.y); ctx.lineTo(s.B.x, s.B.y); ctx.lineTo(s.C.x, s.C.y); ctx.closePath();
        ctx.stroke();
        ctx.restore();
      },
      guides(ctx, s) {
        const o = { color: C.guide, width: 1.5, dash: [6, 6] };
        segment(ctx, s.A, lerp(s.B, s.C, 0.5), o);
        segment(ctx, s.B, lerp(s.C, s.A, 0.5), o);
        segment(ctx, s.C, lerp(s.A, s.B, 0.5), o);
      },
    }),

    pointGame({
      id: 'parallelogramme',
      name: 'Le parallélogramme',
      blurb: 'Placez le quatrième sommet manquant.',
      instruction: 'Cliquez là où se trouve le sommet manquant.',
      tol: 35,
      icon: ICON('<path d="M4 24 10 8h18"/><path d="M28 8l-6 16H4" stroke-dasharray="2 3"/>'),
      make() {
        for (;;) {
          const B = pt(rand(M, W - M), rand(M, H - M));
          const a1 = rand(0, TAU), span = toRad(rand(50, 130)) * (Math.random() < 0.5 ? -1 : 1);
          const A = polar(B, a1, rand(180, 340)), Cc = polar(B, a1 + span, rand(180, 340));
          const D = sub(add(A, Cc), B);
          if (inside(A) && inside(Cc) && inside(D)) return { A, B, C: Cc };
        }
      },
      truth: (s) => sub(add(s.A, s.C), s.B),
      draw(ctx, s) {
        segment(ctx, s.B, s.A);
        segment(ctx, s.B, s.C);
        dot(ctx, s.A, 4.5, C.line);
        dot(ctx, s.B, 4.5, C.line);
        dot(ctx, s.C, 4.5, C.line);
      },
      guides(ctx, s) {
        const D = sub(add(s.A, s.C), s.B);
        const o = { color: C.guide, width: 1.5, dash: [6, 6] };
        segment(ctx, s.A, D, o);
        segment(ctx, s.C, D, o);
      },
    }),

    pointGame({
      id: 'correlation',
      name: 'La corrélation',
      blurb: 'Estimez le coefficient de corrélation d’un nuage de points.',
      instruction: 'Cliquez sur l’échelle pour estimer la corrélation r du nuage.',
      unit: 'r',
      tol: 0.3,
      noLoupe: true, // l'échelle se lit déjà au centième, la loupe masquerait le nuage
      icon: ICON('<path d="M4 4v24h24"/><circle cx="10" cy="22" r="1.4" fill="currentColor"/><circle cx="14" cy="17" r="1.4" fill="currentColor"/><circle cx="17" cy="19" r="1.4" fill="currentColor"/><circle cx="20" cy="12" r="1.4" fill="currentColor"/><circle cx="25" cy="9" r="1.4" fill="currentColor"/>'),
      make() {
        for (;;) {
          const rho = rand(0, 1);
          const n = Math.round(rand(60, 140));
          const xs = [], ys = [];
          for (let i = 0; i < n; i++) {
            const x = gauss();
            xs.push(x);
            ys.push(rho * x + Math.sqrt(1 - rho * rho) * gauss());
          }
          const r = pearson(xs, ys);
          if (!(r >= 0 && r <= 1)) continue;
          const [x0, x1] = [Math.min(...xs), Math.max(...xs)];
          const [y0, y1] = [Math.min(...ys), Math.max(...ys)];
          const pad = 0.06;
          const pts = xs.map((x, i) => [
            Math.round((PLOT.x + PLOT.w * (pad + (1 - 2 * pad) * (x - x0) / (x1 - x0))) * 10) / 10,
            Math.round((PLOT.y + PLOT.h * (1 - pad - (1 - 2 * pad) * (ys[i] - y0) / (y1 - y0))) * 10) / 10,
          ]);
          return { pts, r };
        }
      },
      project: (s, p) => pt(scaleX(scaleValue(p)), SCALE.y),
      truth: (s) => pt(scaleX(s.r), SCALE.y),
      error: (s, p) => Math.abs(scaleValue(p) - s.r),
      ideal: (s, p, n) => pt(scaleX(clamp(s.r + n.du, 0, 1)), SCALE.y),
      aimLabel: (s, p) => `r = ${fmtR(scaleValue(p))}`,
      draw(ctx, s) {
        // axes du nuage
        segment(ctx, pt(PLOT.x, PLOT.y), pt(PLOT.x, PLOT.y + PLOT.h), { color: C.soft, width: 1.5 });
        segment(ctx, pt(PLOT.x, PLOT.y + PLOT.h), pt(PLOT.x + PLOT.w, PLOT.y + PLOT.h), { color: C.soft, width: 1.5 });
        for (const [x, y] of s.pts) dot(ctx, pt(x, y), 3.4, C.line);

        // échelle de 0 à 1
        segment(ctx, pt(SCALE.x0, SCALE.y), pt(SCALE.x1, SCALE.y), { color: C.line, width: 2 });
        ctx.save();
        ctx.font = '400 15px "Atkinson Hyperlegible", system-ui, sans-serif';
        ctx.fillStyle = C.soft;
        ctx.textAlign = 'center';
        for (let i = 0; i <= 10; i++) {
          const x = scaleX(i / 10);
          const major = i % 5 === 0;
          segment(ctx, pt(x, SCALE.y - (major ? 12 : 7)), pt(x, SCALE.y + (major ? 12 : 7)), { color: major ? C.line : C.soft, width: major ? 2 : 1.5 });
          ctx.fillText(i === 0 ? '0' : i === 10 ? '1' : `0,${i}`, x, SCALE.y + 34);
        }
        ctx.restore();
      },
      guides(ctx, s) {
        // droite de régression (en pixels) sur la largeur du nuage
        const xs = s.pts.map((q) => q[0]), ys = s.pts.map((q) => q[1]);
        const n = xs.length;
        const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
        let sxy = 0, sxx = 0;
        for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; }
        const k = sxy / sxx;
        const at = (x) => pt(x, clamp(my + k * (x - mx), PLOT.y, PLOT.y + PLOT.h));
        segment(ctx, at(PLOT.x), at(PLOT.x + PLOT.w), { color: C.guide, width: 2, dash: [8, 6] });

        const t = pt(scaleX(s.r), SCALE.y);
        ctx.save();
        ctx.font = '700 16px "Atkinson Hyperlegible", system-ui, sans-serif';
        ctx.fillStyle = C.truth;
        ctx.textAlign = 'center';
        ctx.fillText(`r = ${fmtR(s.r)}`, clamp(t.x, SCALE.x0 + 30, SCALE.x1 - 30), SCALE.y + 64);
        ctx.restore();
      },
    }),
  ];

  root.JAO = {
    W, H, C, games,
    byId: Object.fromEntries(games.map((g) => [g.id, g])),
    background, segment, dot, ring,
    util: { rand, pt, lerp, dist, clamp, toRad, TAU },
  };
})(window);
