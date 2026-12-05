/* L'œil juste — épreuve de frappe, reprise de DactyloRun.
   Même contrat que les épreuves de mémoire (voir tasks.js) : start(root, api, opts) → { stop() }.
   opts : { duration, car } — durée du chrono en secondes, voiture et piste affichées ou non. */
(function (root) {
  'use strict';

  const G = root.JAO;
  const { clamp } = G.util;

  const WORDS = [...new Set(`le la les un une des et est avoir faire dire aller voir savoir pouvoir vouloir venir prendre donner mettre falloir
parler trouver aimer passer croire penser tenir porter laisser rester sentir vivre rendre comprendre entendre attendre
devenir revenir sortir partir arriver entrer monter tomber écrire lire jouer manger boire dormir courir ouvrir fermer
chercher montrer appeler demander répondre commencer finir gagner perdre payer acheter vendre marcher travailler
apprendre oublier garder changer suivre toucher compter décider préférer espérer répéter élever achever céder mener
créer réussir choisir temps année jour monde vie homme femme enfant soeur fille fils ami amie maison ville pays route
rue voiture école travail main oeil yeux coeur corps voix mot nom chose fois heure minute semaine mois matin soir nuit
été hiver printemps automne eau feu terre air mer ciel soleil lune étoile arbre fleur montagne plage champ jardin porte
table chaise lit livre lettre papier idée raison question réponse histoire guerre paix force peur joie désir musique
chanson café thé pain fromage fruit pomme repas prix argent marché verre tasse assiette cuisine chambre salle église
gare train avion bateau vélo piste course vitesse moteur roue pneu essence pilote équipe sport match but balle jeu début
fin milieu haut bas devant avant encore toujours jamais souvent trop peu beaucoup assez bien mal vite ici puis donc mais
car avec sans pour dans sur sous chez vers entre depuis pendant contre selon dent nez bras jambe pied doigt dos ventre
peau quand comme tout rien chaque autre petit grand jeune vieux beau belle bon nouveau premier dernier long
court fort doux chaud froid blanc noir rouge vert bleu jaune gris rose mur sol toit pont port bois pierre sable neige
pluie vent nuage orage oiseau cheval chien chat poisson lapin souris loup ours renard vache mouton cochon`.split(/\s+/).filter(Boolean))];

  const WINDOW_MS = 5000;   // vitesse instantanée : frappes justes des 5 dernières secondes
  const GAUGE_MAX = 110;
  const TOP_WPM = 100;      // vitesse qui vaut 100 points
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function hash(a, b) {
    let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function carMarkup() {
    const wheel = (cx) => `<g class="wheel" data-cx="${cx}">
        <circle class="tyre" cx="${cx}" cy="53" r="12"/><circle class="rim" cx="${cx}" cy="53" r="7"/>
        <path class="spokes" d="M${cx} 46V60M${cx - 7} 53H${cx + 7}M${cx - 5} 48L${cx + 5} 58M${cx + 5} 48L${cx - 5} 58"/></g>`;
    return `<svg class="ty-car" viewBox="0 0 200 70" focusable="false">
      <g class="flames"><path class="fl1" d="M10 44Q-16 38-44 47Q-16 54 10 50Z"/><path class="fl2" d="M10 45.5Q-4 43-22 47Q-4 51 10 48.8Z"/></g>
      <path class="wing" d="M3 15H36L33 21H6Z"/><path class="strut" d="M15 21H20L25 32H18Z"/>
      <path class="body" d="M10 50L12 34L34 30L70 28Q84 18 104 18L122 20Q140 28 170 36L192 44Q197 48 190 53L170 53A14 14 0 0 0 142 53L62 53A14 14 0 0 0 34 53Z"/>
      <path class="stripe" d="M15 41L70 38L150 41L187 47"/>
      <path class="shine" d="M36 31L70 29.5Q84 20.5 104 19.6"/>
      <path class="glass" d="M80 28Q90 17 106 19L118 21Q110 27 98 28Z"/>
      <circle class="numdisc" cx="56" cy="43" r="7"/><text class="num" x="56" y="46">05</text>
      <rect class="tail" x="10" y="35" width="4" height="6" rx="1"/>
      <ellipse class="head" cx="190" cy="47" rx="3" ry="2"/>
      ${wheel(48)}${wheel(156)}
    </svg>`;
  }

  // Compteur de vitesse : cadran gradué de 0 à GAUGE_MAX mots par minute.
  const gaugeAng = (v) => -120 + 240 * (v / GAUGE_MAX);
  const GAUGE_SVG = (() => {
    const cx = 100, cy = 100, r = 84;
    const pt = (a, rad) => {
      const t = a * Math.PI / 180;
      return [cx + rad * Math.sin(t), cy - rad * Math.cos(t)];
    };
    const arc = (v0, v1, rad) => {
      const a0 = gaugeAng(v0), a1 = gaugeAng(v1);
      const [x0, y0] = pt(a0, rad), [x1, y1] = pt(a1, rad);
      return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${rad} ${rad} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
    };
    let s = '<svg viewBox="0 0 200 200" aria-hidden="true" focusable="false"><circle class="g-face" cx="100" cy="100" r="96"/>';
    const bands = [[0, 40, '#3b4466'], [40, 70, '#ffc629'], [70, 90, '#ff3352'], [90, GAUGE_MAX, '#a259ff']];
    for (const [a, b, c] of bands) s += `<path class="g-band" d="${arc(a, b, r - 2)}" stroke="${c}"/>`;
    const labelled = [0, 30, 60, 90, GAUGE_MAX];
    for (let v = 0; v <= GAUGE_MAX; v += 10) {
      const major = labelled.includes(v);
      const [x0, y0] = pt(gaugeAng(v), r - 8), [x1, y1] = pt(gaugeAng(v), major ? r - 20 : r - 14);
      s += `<line class="g-tick${major ? ' major' : ''}" x1="${x0.toFixed(2)}" y1="${y0.toFixed(2)}" x2="${x1.toFixed(2)}" y2="${y1.toFixed(2)}"/>`;
      if (major) {
        const [lx, ly] = pt(gaugeAng(v), r - 32);
        s += `<text class="g-label" x="${lx.toFixed(2)}" y="${ly.toFixed(2)}">${v}</text>`;
      }
    }
    s += `<line class="g-needle" x1="100" y1="112" x2="100" y2="30"/>
      <circle class="g-hub" cx="100" cy="100" r="6"/>
      <text class="g-wpm" x="100" y="150">0</text>
      <text class="g-unit" x="100" y="163">MPM</text>
      <text class="g-kmh" x="100" y="182">0 km/h</text></svg>`;
    return s;
  })();

  const STARS = Array.from({ length: 70 }, (_, i) => ({ x: hash(i, 11), y: hash(i, 12), r: hash(i, 13) < 0.85 ? 1 : 2, tw: hash(i, 14) }));

  const ICON = (body) =>
    `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

  const dactylo = {
    id: 'dactylo',
    kind: 'task',
    family: 'keys',
    practiceRounds: 1,
    seconds: (o) => o.duration + 10,
    name: 'Dactylo run',
    blurb: 'Tapez un maximum de mots justes avant la fin du chrono. 100 mots par minute valent 100 points.',
    instruction: 'Tapez les mots, Espace pour valider. Le chrono part à la première lettre.',
    icon: ICON('<rect x="3" y="9" width="26" height="15" rx="2.5"/><path d="M7 13.5h2M11.5 13.5h2M16 13.5h2M20.5 13.5h2M7 17.5h2M23 17.5h2M11 20.5h10"/>'),
    options: [
      { key: 'duration', label: 'Durée', min: 15, max: 120, step: 15, def: 30, fmt: (v) => `${v} s` },
      { key: 'car', type: 'toggle', label: 'Voiture et piste', def: true },
    ],
    optionsNote: 'Le chrono part à la première lettre. Sans la voiture, il ne reste que les mots et le chrono.',

    start(rootEl, api, opts) {
      const duration = opts.duration;
      const withCar = opts.car;
      rootEl.innerHTML = `
        <div class="ty">
          ${withCar ? `
          <div class="ty-track">
            <canvas class="ty-canvas" aria-hidden="true"></canvas>
            <div class="ty-cars" aria-hidden="true">${carMarkup()}</div>
            <div class="ty-hud"><span class="ty-pill">Série <b class="ty-combo">0</b></span></div>
            <div class="ty-banner" aria-hidden="true"></div>
            <div class="ty-gauge" aria-hidden="true">${GAUGE_SVG}</div>
          </div>` : ''}
          <div class="ty-words-box"><div class="ty-words-clip"><div class="ty-words"></div></div></div>
          <div class="ty-row">
            <label class="sr-only" for="ty-input">Tapez le mot surligné puis appuyez sur Espace</label>
            <input id="ty-input" class="ty-input" type="text" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="next">
            <div class="ty-timer" role="timer" aria-label="Secondes restantes">${duration}</div>
          </div>
        </div>`;

      const q = (s) => rootEl.querySelector(s);
      const el = {
        box: q('.ty'), track: q('.ty-track'), canvas: q('.ty-canvas'), car: q('.ty-car'),
        combo: q('.ty-combo'), banner: q('.ty-banner'), words: q('.ty-words'),
        input: q('.ty-input'), timer: q('.ty-timer'),
        needle: q('.g-needle'), gWpm: q('.g-wpm'), gKmh: q('.g-kmh'),
      };
      const carWheels = el.car ? [...el.car.querySelectorAll('.wheel')] : [];

      let dead = false, raf = 0;
      let timers = [];
      const later = (fn, ms) => timers.push(setTimeout(fn, ms));

      const S = {
        words: [], spans: [], idx: 0,
        running: false, finished: false, done: false, t0: 0, elapsed: 0,
        ksTimes: [], ksHead: 0,
        correctKs: 0, wrongKs: 0, okWords: 0, badWords: 0,
        combo: 0, wordFaulted: false, wasOk: true, maxOk: 0,
        outro: 0, finalWpm: 0, lineTop: -1,
      };
      const fx = {
        disp: 0, penalty: 0, skid: 0, boost: 0, dist: 0, wheelA: 0,
        tier: 0, nitro: false, finishX: null, smoke: [], streaks: [], time: 0,
      };

      /* ---------- mots ---------- */
      function pickWords(n) {
        const out = [];
        let prev = S.words[S.words.length - 1];
        for (let i = 0; i < n; i++) {
          let w;
          do { w = WORDS[Math.floor(Math.random() * WORDS.length)]; } while (w === prev);
          out.push(w); prev = w;
        }
        return out;
      }
      function appendWords(n) {
        const frag = document.createDocumentFragment();
        for (const w of pickWords(n)) {
          const span = document.createElement('span');
          span.className = 'ty-w';
          span.textContent = w;
          S.words.push(w); S.spans.push(span);
          frag.appendChild(span);
          frag.appendChild(document.createTextNode(' '));
        }
        el.words.appendChild(frag);
      }
      function renderCurrent(value) {
        const span = S.spans[S.idx], word = S.words[S.idx];
        const nodes = [];
        const n = Math.max(word.length, value.length);
        for (let i = 0; i < n; i++) {
          const l = document.createElement('span');
          if (i < word.length) {
            l.textContent = word[i];
            if (i < value.length) l.className = value[i] === word[i] ? 'l-ok' : 'l-bad';
          } else {
            l.textContent = value[i];
            l.className = 'l-extra';
          }
          if (i === value.length) l.classList.add('l-caret');
          nodes.push(l);
        }
        span.replaceChildren(...nodes);
        // Deux lignes visibles : on fait défiler dès que le mot courant change de ligne.
        const top = span.offsetTop;
        if (top !== S.lineTop) {
          S.lineTop = top;
          el.words.style.transform = `translateY(${-top}px)`;
        }
      }

      /* ---------- vitesse ---------- */
      function liveWpm(now) {
        if (!S.running) return 0;
        const from = now - WINDOW_MS;
        while (S.ksHead < S.ksTimes.length && S.ksTimes[S.ksHead] < from) S.ksHead++;
        const count = S.ksTimes.length - S.ksHead;
        const winS = clamp((now - S.t0) / 1000, 1, WINDOW_MS / 1000);
        return (count / 5) * (60 / winS);
      }

      /* ---------- partie ---------- */
      function onFault() {
        S.wordFaulted = true;
        if (!withCar) return;
        fx.penalty = 1;
        fx.skid = 1;
        puffSmoke(14);
        el.track.classList.add('hit');
        later(() => el.track.classList.remove('hit'), 260);
      }

      function commitWord(typed) {
        const word = S.words[S.idx];
        const span = S.spans[S.idx];
        span.textContent = word;
        span.classList.remove('cur');
        if (typed === word) {
          span.classList.add('ok');
          S.correctKs += word.length + 1;   // l'espace compte comme une frappe
          S.okWords++;
          S.ksTimes.push(performance.now());
          S.combo++;
          if (S.combo % 10 === 0 && withCar) { fx.boost = 1; showBanner(`COMBO x${S.combo}`, ''); }
        } else {
          span.classList.add('bad');
          S.wrongKs += Math.max(typed.length, 1) + 1;
          S.badWords++;
          if (!S.wordFaulted) onFault();
          S.combo = 0;
        }
        if (el.combo) el.combo.textContent = S.combo;
        S.idx++;
        S.wordFaulted = false; S.wasOk = true; S.maxOk = 0;
        if (S.idx > S.words.length - 40) appendWords(80);
        S.spans[S.idx].classList.add('cur');
        renderCurrent('');
        el.input.classList.remove('err');
        el.input.removeAttribute('aria-invalid');
      }

      function handleInput(e) {
        if (S.finished) { el.input.value = ''; return; }
        const now = performance.now();
        const v = el.input.value;
        if (!S.running) {
          if (!v.trim()) { el.input.value = ''; return; }
          S.running = true;
          S.t0 = now;
          api.instr('Espace valide le mot. Une faute non corrigée compte le mot faux.');
        }
        const ws = v.search(/\s/);
        if (ws !== -1) {
          const typed = v.slice(0, ws);
          el.input.value = '';
          if (typed.length) commitWord(typed);
          return;
        }
        const word = S.words[S.idx];
        const ok = word.startsWith(v);
        if (ok && v.length > S.maxOk) {
          for (let i = S.maxOk; i < v.length; i++) S.ksTimes.push(now);
          S.maxOk = v.length;
        }
        const composing = e && e.isComposing;
        if (!ok && S.wasOk && !composing) onFault();
        if (!composing) S.wasOk = ok;
        el.input.classList.toggle('err', !ok);
        if (ok) el.input.removeAttribute('aria-invalid'); else el.input.setAttribute('aria-invalid', 'true');
        renderCurrent(v);
      }

      function finish() {
        S.running = false;
        S.finished = true;
        S.elapsed = duration;
        S.finalWpm = Math.round((S.correctKs / 5) * (60 / duration));
        el.input.value = '';
        el.input.disabled = true;
        el.input.classList.remove('err');
        el.timer.textContent = '0';
        S.outro = 0;
        api.instr('Drapeau à damier&nbsp;!');
      }

      // Après la ligne d'arrivée : bilan à la place des mots, puis score pour le jeu.
      function wrapUp() {
        S.done = true;
        const total = S.correctKs + S.wrongKs;
        const acc = total ? Math.round((S.correctKs / total) * 1000) / 10 : 0;
        const accTxt = String(acc).replace('.', ',');
        const score = clamp(Math.round(S.finalWpm / TOP_WPM * 100), 0, 100);
        const wordsBox = q('.ty-words-box');
        const row = q('.ty-row');
        if (row) row.remove();
        if (wordsBox) {
          wordsBox.outerHTML = `
            <div class="ty-result">
              <p class="ty-result-wpm"><b>${S.finalWpm}</b> mots par minute</p>
              <p class="ty-result-stats">Précision ${accTxt}&nbsp;% · <span class="ok">${S.okWords} mot${S.okWords > 1 ? 's' : ''} juste${S.okWords > 1 ? 's' : ''}</span> · <span class="bad">${S.badWords} faux</span></p>
            </div>`;
        }
        setNitro(false);
        api.finish({
          score,
          text: `<span class="hit">${S.finalWpm} mots par minute</span>, précision ${accTxt}&nbsp;%.`,
        });
      }

      /* ---------- bannière et nitro ---------- */
      function showBanner(text, cls) {
        const b = el.banner;
        if (!b) return;
        b.className = 'ty-banner';
        b.textContent = text;
        void b.offsetWidth;
        b.className = `ty-banner show ${cls}`;
        later(() => { if (b.textContent === text) b.className = 'ty-banner'; }, 1400);
      }
      function setNitro(on) {
        if (fx.nitro === on) return;
        fx.nitro = on;
        el.box.classList.toggle('nitro', on);
        if (on) showBanner('NITRO', 'nitro-txt');
      }

      /* ---------- piste (canvas) ---------- */
      const ctx = el.canvas ? el.canvas.getContext('2d') : null;
      const buf = document.createElement('canvas');
      const bctx = buf.getContext('2d');
      const V = { W: 0, H: 0, s: 1, dpr: 1, horizon: 0, roadTop: 0, roadBot: 0, carX: 0, carW: 0, carH: 0, carLane: 0 };
      let skyGrad = null;
      const NUM_FONT = '"Bahnschrift", "DIN Condensed", "Barlow Condensed", "Roboto Condensed", "Arial Narrow", sans-serif';

      function resize() {
        if (!el.track) return;
        const r = el.track.getBoundingClientRect();
        V.dpr = Math.min(window.devicePixelRatio || 1, 2);
        V.W = Math.max(1, r.width); V.H = Math.max(1, r.height);
        for (const c of [el.canvas, buf]) { c.width = Math.round(V.W * V.dpr); c.height = Math.round(V.H * V.dpr); }
        V.s = clamp(V.W / 900, 0.55, 1.3);
        V.horizon = V.H * 0.42;
        V.roadTop = V.H * 0.58;
        V.roadBot = V.H * 0.9;
        skyGrad = bctx.createLinearGradient(0, 0, 0, V.roadTop);
        skyGrad.addColorStop(0, '#050816');
        skyGrad.addColorStop(0.7, '#111a44');
        skyGrad.addColorStop(1, '#2a1c46');
        V.carW = clamp(V.W * 0.2, 90, 210);
        V.carH = V.carW * 0.35;
        V.carX = V.W * 0.18;
        V.carLane = V.roadTop + (V.roadBot - V.roadTop) * 0.82;
        Object.assign(el.car.style, { width: `${V.carW}px`, height: `${V.carH}px`, left: `${V.carX}px`, top: `${V.carLane - V.carH * 65 / 70}px` });
      }

      function drawStands(c, off) {
        const { W, s, horizon } = V;
        const tile = 280 * s, px = off * 0.22;
        const base = horizon + 26 * s;
        const crowd = ['#ff3352', '#ffc629', '#e8ebf5', '#5b6aa8', '#29e3ff', '#7d86ad'];
        for (let i = Math.floor(px / tile); i * tile - px < W; i++) {
          const x = i * tile - px;
          if (hash(i, 1) < 0.22) {
            // pylône d'éclairage
            const tx = x + tile * 0.5;
            c.fillStyle = '#1a2142';
            c.fillRect(tx - 2 * s, horizon - 70 * s, 4 * s, base - horizon + 70 * s);
            const g = c.createRadialGradient(tx, horizon - 74 * s, 2, tx, horizon - 74 * s, 70 * s);
            g.addColorStop(0, 'rgba(255,230,160,.55)'); g.addColorStop(1, 'rgba(255,198,41,0)');
            c.fillStyle = g; c.fillRect(tx - 70 * s, horizon - 144 * s, 140 * s, 140 * s);
            c.fillStyle = '#fff4cf';
            for (let k = 0; k < 4; k++) c.fillRect(tx - 12 * s + k * 6.5 * s, horizon - 78 * s, 5 * s, 6 * s);
            continue;
          }
          const h = (48 + hash(i, 2) * 26) * s;
          const x0 = x + 10 * s, x1 = x + tile - 10 * s;
          c.fillStyle = '#151b3a';
          c.beginPath(); c.moveTo(x0, base); c.lineTo(x0, base - h); c.lineTo(x1, base - h + 14 * s); c.lineTo(x1, base); c.closePath(); c.fill();
          c.strokeStyle = 'rgba(255,198,41,.55)'; c.lineWidth = 2 * s;
          c.beginPath(); c.moveTo(x0 - 4 * s, base - h - 4 * s); c.lineTo(x1 + 4 * s, base - h + 10 * s); c.stroke();
          const step = 6 * s;
          for (let row = 0; row < 5; row++) {
            const ry = base - h + 12 * s + row * 8 * s;
            for (let col = 0, cx = x0 + 6 * s; cx < x1 - 6 * s; col++, cx += step) {
              const hv = hash(i * 131 + col, row);
              if (hv < 0.3) continue;
              c.fillStyle = crowd[Math.floor(hv * 1000) % crowd.length];
              c.globalAlpha = 0.35 + hv * 0.35;
              c.fillRect(cx, ry + (col % 2) * s, 2.6 * s, 3.2 * s);
            }
          }
          c.globalAlpha = 1;
          if (!reduceMotion.matches) {
            // flashs d'appareils photo dans la tribune
            for (let k = 0; k < 3; k++) {
              if (hash(i * 7 + k, Math.floor(fx.time * 5)) > 0.97) {
                const fxx = x0 + hash(i, k + 40) * (x1 - x0), fyy = base - h + 12 * s + hash(i, k + 50) * 34 * s;
                const g = c.createRadialGradient(fxx, fyy, 0, fxx, fyy, 9 * s);
                g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
                c.fillStyle = g; c.fillRect(fxx - 9 * s, fyy - 9 * s, 18 * s, 18 * s);
              }
            }
          }
        }
      }

      function drawLamps(c, off) {
        const { W, s, horizon, roadTop } = V;
        const sp = 240 * s, px = off * 0.6;
        for (let i = Math.floor(px / sp) - 1; i * sp - px < W + 40 * s; i++) {
          const x = i * sp - px;
          const hy = horizon - 30 * s;
          const cone = c.createLinearGradient(0, hy, 0, roadTop);
          cone.addColorStop(0, 'rgba(255,198,41,.22)'); cone.addColorStop(1, 'rgba(255,198,41,0)');
          c.fillStyle = cone;
          c.beginPath(); c.moveTo(x + 14 * s, hy); c.lineTo(x - 30 * s, roadTop); c.lineTo(x + 62 * s, roadTop); c.closePath(); c.fill();
          c.fillStyle = '#232a4d';
          c.fillRect(x - 1.5 * s, hy, 3 * s, roadTop - hy - 6 * s);
          c.fillRect(x - 1.5 * s, hy, 18 * s, 2.5 * s);
          const g = c.createRadialGradient(x + 15 * s, hy + 3 * s, 0, x + 15 * s, hy + 3 * s, 22 * s);
          g.addColorStop(0, 'rgba(255,214,120,.95)'); g.addColorStop(0.25, 'rgba(255,198,41,.5)'); g.addColorStop(1, 'rgba(255,198,41,0)');
          c.fillStyle = g; c.fillRect(x - 8 * s, hy - 20 * s, 46 * s, 46 * s);
        }
      }

      function drawRoad(c, off) {
        const { W, H, s, roadTop, roadBot } = V;
        // muret et panneaux
        const wallTop = roadTop - 16 * s;
        c.fillStyle = '#1a2040'; c.fillRect(0, wallTop, W, roadTop - wallTop);
        c.fillStyle = '#3a4370'; c.fillRect(0, wallTop, W, 2 * s);
        const ps = 360 * s, ppx = off * 0.95;
        for (let i = Math.floor(ppx / ps); i * ps - ppx < W; i++) {
          const x = i * ps - ppx;
          c.fillStyle = hash(i, 3) < 0.5 ? 'rgba(255,51,82,.55)' : 'rgba(255,198,41,.45)';
          c.fillRect(x + 20 * s, wallTop + 4 * s, 120 * s, 8 * s);
        }
        // asphalte
        const ag = c.createLinearGradient(0, roadTop, 0, roadBot);
        ag.addColorStop(0, '#181d33'); ag.addColorStop(1, '#10142a');
        c.fillStyle = ag; c.fillRect(0, roadTop, W, roadBot - roadTop);
        // vibreurs
        const kw = 26 * s, kpx = off % (kw * 2);
        for (const [y, h] of [[roadTop, 5 * s], [roadBot - 5 * s, 5 * s]]) {
          c.fillStyle = '#e8ebf5'; c.fillRect(0, y, W, h);
          c.fillStyle = '#ff3352';
          for (let x = -kpx; x < W; x += kw * 2) c.fillRect(x, y, kw, h);
        }
        // pointillés centraux
        const mid = (roadTop + roadBot) / 2 + 4 * s;
        const dl = 44 * s, dpx = off % (dl * 2);
        c.fillStyle = 'rgba(232,235,245,.75)';
        for (let x = -dpx; x < W; x += dl * 2) c.fillRect(x, mid - 1.5 * s, dl, 3 * s);
        if (fx.finishX !== null && fx.finishX > -40 && fx.finishX < W + 40) drawFinish(c, fx.finishX);
        // bas-côté
        c.fillStyle = '#0a1210'; c.fillRect(0, roadBot, W, H - roadBot);
      }

      function drawFinish(c, x) {
        const { s, roadTop, roadBot } = V;
        const sq = 7 * s;
        for (let y = roadTop, r = 0; y < roadBot; y += sq, r++) {
          for (let k = 0; k < 2; k++) {
            c.fillStyle = (r + k) % 2 ? '#e8ebf5' : '#050816';
            c.fillRect(x + k * sq, y, sq, Math.min(sq, roadBot - y));
          }
        }
        // portique
        const top = V.horizon - 6 * s;
        c.fillStyle = '#2a3157';
        c.fillRect(x - 4 * s, top, 4 * s, roadTop - top);
        c.fillStyle = '#ffc629';
        c.fillRect(x - 4 * s, top, 70 * s, 16 * s);
        c.fillStyle = '#1a1300';
        c.font = `italic 800 ${11 * s}px ${NUM_FONT}`;
        c.textBaseline = 'middle';
        c.fillText('ARRIVÉE', x + 4 * s, top + 8.5 * s);
      }

      function drawCones(c, off) {
        const { W, H, s } = V;
        const sp = 200 * s, px = off * 1.25;
        const by = H - 4 * s;
        for (let i = Math.floor(px / sp); i * sp - px < W + 20; i++) {
          const x = i * sp - px + 40 * s;
          const h = 20 * s, w = 13 * s;
          c.fillStyle = '#ff3352';
          c.beginPath(); c.moveTo(x - w / 2, by); c.lineTo(x, by - h); c.lineTo(x + w / 2, by); c.closePath(); c.fill();
          c.fillStyle = '#ffc629';
          c.fillRect(x - w * 0.27, by - h * 0.55, w * 0.54, 3 * s);
          c.fillStyle = '#05070d';
          c.fillRect(x - w * 0.7, by, w * 1.4, 2.5 * s);
        }
      }

      function drawParticles(c, dt, pxSpeed) {
        const { W, s } = V;
        // traînées de vitesse
        if (fx.tier >= 1 && !reduceMotion.matches) {
          const rate = fx.tier === 1 ? 18 : fx.tier === 2 ? 34 : 60;
          let n = rate * dt;
          while (n > 0) {
            if (Math.random() < n) fx.streaks.push({ x: W + 10, y: Math.random() * V.H * 0.95, len: (40 + Math.random() * 90) * s, k: 1.4 + Math.random() * 0.8 });
            n -= 1;
          }
        }
        c.lineWidth = 1.5 * s;
        for (let i = fx.streaks.length - 1; i >= 0; i--) {
          const p = fx.streaks[i];
          p.x -= pxSpeed * p.k * dt;
          if (p.x + p.len < 0) { fx.streaks.splice(i, 1); continue; }
          c.strokeStyle = fx.nitro ? 'rgba(41,227,255,.55)' : 'rgba(232,235,245,.4)';
          c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x + p.len, p.y); c.stroke();
        }
        // fumée
        for (let i = fx.smoke.length - 1; i >= 0; i--) {
          const p = fx.smoke[i];
          p.life -= dt;
          if (p.life <= 0) { fx.smoke.splice(i, 1); continue; }
          p.x += (p.vx - pxSpeed * 0.6) * dt; p.y += p.vy * dt; p.r += 26 * s * dt;
          c.fillStyle = `rgba(170,178,205,${(p.life / p.max) * 0.45})`;
          c.beginPath(); c.arc(p.x, p.y, p.r, 0, Math.PI * 2); c.fill();
        }
      }

      const carOffsetX = () => -V.carW * 0.12 * fx.skid;
      function puffSmoke(n) {
        const { s } = V;
        const x = V.carX + V.carW * 0.05 + carOffsetX(), y = V.carLane - 6 * s;
        for (let i = 0; i < n; i++) {
          const max = 0.6 + Math.random() * 0.6;
          fx.smoke.push({ x: x + Math.random() * V.carW * 0.7, y: y - Math.random() * 6 * s, r: (4 + Math.random() * 6) * s, vx: -20 - Math.random() * 40, vy: -10 - Math.random() * 30, life: max, max });
        }
      }

      function render(dt, pxSpeed) {
        const c = bctx;
        c.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
        c.fillStyle = skyGrad; c.fillRect(0, 0, V.W, V.roadTop);
        for (const st of STARS) {
          c.globalAlpha = reduceMotion.matches ? 0.6 : 0.35 + 0.4 * Math.abs(Math.sin(fx.time * 1.3 + st.tw * 9));
          c.fillStyle = '#e8ebf5';
          c.fillRect(st.x * V.W, st.y * V.horizon * 0.9, st.r, st.r);
        }
        c.globalAlpha = 1;
        drawStands(c, fx.dist);
        drawLamps(c, fx.dist);
        drawRoad(c, fx.dist);
        drawCones(c, fx.dist);
        drawParticles(c, dt, pxSpeed);

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, el.canvas.width, el.canvas.height);
        ctx.globalAlpha = 1;
        ctx.drawImage(buf, 0, 0);
        if (fx.tier === 3 && !reduceMotion.matches) {
          // flou de mouvement : copies décalées vers l'arrière
          for (let k = 1; k <= 4; k++) {
            ctx.globalAlpha = 0.2 - k * 0.03;
            ctx.drawImage(buf, k * 7 * V.dpr, 0);
          }
          ctx.globalAlpha = 1;
        }
      }

      /* ---------- boucle ---------- */
      let lastT = performance.now();
      function frame(now) {
        if (dead) return;
        const dt = Math.min(0.05, (now - lastT) / 1000);
        lastT = now;
        fx.time += dt;

        if (S.running) {
          S.elapsed = (now - S.t0) / 1000;
          const left = Math.max(0, Math.ceil(duration - S.elapsed));
          if (String(left) !== el.timer.textContent) {
            el.timer.textContent = left;
            el.timer.classList.toggle('low', left <= Math.min(10, duration / 3));
          }
          if (S.elapsed >= duration) finish();
        }

        if (S.finished && !S.done) {
          S.outro += dt;
          if (S.outro > (withCar && !reduceMotion.matches ? 1.6 : 0.3)) wrapUp();
        }

        if (withCar) drawCar(now, dt);
        raf = requestAnimationFrame(frame);
      }

      function drawCar(now, dt) {
        // vitesse affichée : suit la vitesse instantanée, freinée par les fautes, poussée par les séries
        let target = 0;
        if (S.running) target = liveWpm(now);
        else if (S.finished && !S.done) target = Math.max(S.finalWpm, 35);
        fx.penalty = Math.max(0, fx.penalty - dt / 0.9);
        fx.boost = Math.max(0, fx.boost - dt / 2.5);
        fx.skid = Math.max(0, fx.skid - dt / 0.5);
        const goal = target * (1 - 0.6 * fx.penalty) * (1 + 0.15 * fx.boost);
        fx.disp += (goal - fx.disp) * (1 - Math.exp(-dt * 4));
        if (fx.disp < 0.05 && goal === 0) fx.disp = 0;

        const w = fx.disp;
        fx.tier = w < 40 ? 0 : w < 70 ? 1 : w < 100 ? 2 : 3;
        if (S.running) {
          if (!fx.nitro && w > 100) setNitro(true);
          else if (fx.nitro && w < 95) setNitro(false);
        }
        if (fx.nitro) fx.tier = 3;

        const pxSpeed = w * 6 * V.s;
        fx.dist += pxSpeed * dt;

        // ligne d'arrivée : elle approche pendant les 5 dernières secondes
        if (S.running && S.elapsed >= duration - 5) {
          fx.finishX = V.carX + V.carW + (duration - S.elapsed) * V.W * 0.11;
        } else if (S.finished && fx.finishX !== null) {
          fx.finishX -= pxSpeed * dt;
        }

        render(dt, pxSpeed);

        const wheelR = V.carW * 12 / 200;
        fx.wheelA += (pxSpeed * dt) / wheelR;
        const deg = (fx.wheelA * 180 / Math.PI) % 360;
        for (const wh of carWheels) wh.setAttribute('transform', `rotate(${deg.toFixed(1)} ${wh.dataset.cx} 53)`);
        const calm = reduceMotion.matches;
        const bob = calm ? 0 : Math.sin(fx.time * 28) * 0.6 * Math.min(1, w / 40);
        const skidRot = calm ? 0 : -3 * fx.skid * Math.sin(fx.time * 45);
        el.car.style.transform = `translate(${carOffsetX().toFixed(1)}px, ${bob.toFixed(2)}px) rotate(${skidRot.toFixed(2)}deg)`;
        el.car.classList.toggle('flames-on', fx.tier >= 2 || fx.boost > 0.05);
        if (fx.skid > 0.3 && Math.random() < 0.5) puffSmoke(1);

        // tremblement de la piste à haute vitesse
        if (fx.tier >= 2 && !calm && S.running) {
          const a = fx.tier === 3 ? 2.2 : 1.2;
          el.track.style.transform = `translate(${((Math.random() - 0.5) * a).toFixed(2)}px, ${((Math.random() - 0.5) * a).toFixed(2)}px)`;
        } else if (el.track.style.transform) {
          el.track.style.transform = '';
        }

        el.needle.setAttribute('transform', `rotate(${gaugeAng(clamp(w, 0, GAUGE_MAX)).toFixed(2)} 100 100)`);
        const rw = Math.round(w);
        if (el.gWpm.textContent !== String(rw)) {
          el.gWpm.textContent = rw;
          el.gKmh.textContent = `${rw * 3} km/h`;
        }
      }

      /* ---------- mise en route ---------- */
      appendWords(160);
      S.spans[0].classList.add('cur');
      renderCurrent('');
      el.input.addEventListener('input', handleInput);
      el.input.addEventListener('compositionend', () => handleInput({ isComposing: false }));
      // Un clic n'importe où sur l'épreuve rend la main au champ de frappe.
      el.box.addEventListener('pointerdown', (e) => {
        if (e.target !== el.input && !S.finished) { e.preventDefault(); el.input.focus({ preventScroll: true }); }
      });
      let ro = null;
      if (withCar) {
        ro = new ResizeObserver(resize);
        ro.observe(el.track);
        resize();
      }
      el.input.focus({ preventScroll: true });
      api.hint({});   // la régie n'affiche que « en cours »
      raf = requestAnimationFrame(frame);

      return {
        stop() {
          dead = true;
          cancelAnimationFrame(raf);
          timers.forEach(clearTimeout); timers = [];
          if (ro) ro.disconnect();
        },
      };
    },
  };

  G.games.push(dactylo);
  G.byId[dactylo.id] = dactylo;
})(window);
