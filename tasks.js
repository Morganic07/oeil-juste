/* L'œil juste — épreuves de mémoire.
   Contrairement aux épreuves de géométrie (un clic sur la planche), chacune
   pilote sa propre interface posée sur la planche, puis rend un score sur 100.
   Toutes montent d'un cran à chaque réussite : on joue jusqu'à l'erreur, ou
   jusqu'au plafond d'affichage.

   Contrat : start(root, api) → { stop() }
     api.finish({ score, text })  fin de l'épreuve (text : HTML du bilan)
     api.instr(html)              consigne sous la planche
     api.hint({ text, grid, seq }) ce que la régie doit afficher
     api.assist()                 'off' | 'on'
*/
(function (root) {
  'use strict';

  const G = root.JAO;
  const { clamp } = G.util;
  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  const ICON = (body) =>
    `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

  /* ------------------------------------------------------------------ */
  const chiffres = {
    id: 'chiffres',
    kind: 'task',
    family: 'mind',
    seconds: 40,
    name: 'Les chiffres',
    blurb: 'Retenez 10 chiffres en quelques secondes, puis un de plus à chaque réussite.',
    instruction: 'Mémorisez le nombre, puis tapez-le.',
    icon: ICON('<rect x="4" y="6" width="24" height="20" rx="3"/><path d="M10 13l2-1.5V21"/><path d="M16 13.5a2 2 0 1 1 3.4 1.4L16 21h4.5"/>'),
    start(rootEl, api) {
      const FIRST = 10;    // longueur de départ
      const TOP = 18;      // longueur qui vaut 100 points
      const LIMIT = 40;    // garde-fou d'affichage
      let n = FIRST, best = 0, number = '';
      let timers = [];
      const later = (fn, ms) => timers.push(setTimeout(fn, ms));
      // 10 chiffres : 3,5 s ; chaque chiffre en plus ajoute 0,2 s.
      const showTime = (len) => 1500 + 200 * len;
      // Lecture par paquets de 3, comme un numéro de téléphone.
      const grouped = (s) => s.replace(/(\d{3})(?=\d)/g, '$1 ');

      function show() {
        number = String(1 + Math.floor(Math.random() * 9));
        while (number.length < n) number += Math.floor(Math.random() * 10);
        const dur = showTime(n);
        rootEl.innerHTML = `
          <div class="task-center">
            <p class="task-kicker">${n} chiffres, ${(dur / 1000).toFixed(1).replace('.', ',')} s</p>
            <p class="num-show">${grouped(number)}</p>
            <div class="timebar"><i style="animation-duration:${dur}ms"></i></div>
          </div>`;
        api.instr('Mémorisez le nombre.');
        api.hint({ text: grouped(number) });
        later(ask, dur);
      }
      function ask() {
        rootEl.innerHTML = `
          <form class="task-center num-form" novalidate>
            <label class="task-kicker" for="num-in">Quel était le nombre&nbsp;? (${n} chiffres)</label>
            <input id="num-in" class="num-input" inputmode="numeric" autocomplete="off" spellcheck="false" maxlength="${n}">
            <button class="btn btn-primary" type="submit">Valider</button>
          </form>`;
        const form = rootEl.querySelector('form');
        const input = form.querySelector('input');
        // Chiffres seulement : rien d'autre ne s'affiche dans le champ.
        input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, ''); });
        form.addEventListener('submit', (e) => { e.preventDefault(); check(input.value); });
        input.focus({ preventScroll: true });
        api.instr('Tapez le nombre, puis Entrée.');
        api.hint({ text: grouped(number) });
      }
      function check(answer) {
        if (answer !== number) return end(answer);
        best = n;
        if (n >= LIMIT) return end(answer);
        rootEl.innerHTML = `
          <div class="task-center">
            <p class="task-kicker">Correct, on passe à ${n + 1} chiffres</p>
            <p class="num-show is-ok">${grouped(number)}</p>
          </div>`;
        n += 1;
        later(show, 900);
      }
      function end(answer) {
        // 10 chiffres retenus : 11 points ; 18 et plus : 100.
        const score = best < FIRST ? 0 : Math.round(clamp((best - FIRST + 1) / (TOP - FIRST + 1), 0, 1) * 100);
        const won = answer === number;
        const diff = [...number].map((d, i) => (answer[i] === d ? d : `<mark>${d}</mark>`)).join('');
        rootEl.innerHTML = `
          <div class="task-center">
            <p class="task-kicker">${won ? 'Plafond d’affichage atteint' : 'Le nombre était'}</p>
            <p class="num-show">${won ? grouped(number) : diff}</p>
            ${won ? '' : `<p class="task-hint">Votre réponse&nbsp;: ${esc(answer) || '(vide)'}</p>`}
          </div>`;
        api.finish({
          score,
          text: best
            ? `Vous avez retenu jusqu’à <span class="hit">${best} chiffres</span>.`
            : `Le premier nombre de ${FIRST} chiffres n’a pas été retenu.`,
        });
      }

      show();
      return { stop() { timers.forEach(clearTimeout); timers = []; } };
    },
  };

  /* ------------------------------------------------------------------ */
  const cases = {
    id: 'cases',
    kind: 'task',
    family: 'mind',
    seconds: 50,
    name: 'Les cases',
    blurb: 'Une grille de 5 sur 5 à 8 sur 8 s’allume de moins en moins longtemps. Retrouvez les cases.',
    instruction: 'Retenez les cases allumées, puis cliquez-les.',
    icon: ICON('<rect x="4" y="4" width="10" height="10" rx="1.5"/><rect x="18" y="4" width="10" height="10" rx="1.5" fill="currentColor"/><rect x="4" y="18" width="10" height="10" rx="1.5" fill="currentColor"/><rect x="18" y="18" width="10" height="10" rx="1.5"/>'),
    start(rootEl, api) {
      const TOP = 8;        // niveaux réussis qui valent 100 points (8×8 affichée 0,5 s)
      const LIVES = 2, MISSES = 3;
      const MIN_SIZE = 5, MAX_SIZE = 8;
      let level = 1, lives = LIVES, done = 0, misses = 0, phase = 'show';
      let size = MIN_SIZE, targets = new Set(), found = new Set();
      let timers = [];
      const later = (fn, ms) => timers.push(setTimeout(fn, ms));
      // La grille gagne une ligne et une colonne à chaque niveau : 5×5, 6×6, 7×7, puis 8×8 pour la suite.
      const sizeFor = (l) => Math.min(MAX_SIZE, MIN_SIZE - 1 + l);
      // Environ 22 % des cases s'allument, pour que la grille ne paraisse jamais vide :
      // 6 sur 5×5, 8 sur 6×6, 11 sur 7×7, 14 sur 8×8.
      const tilesFor = (l) => Math.round(sizeFor(l) ** 2 * 0.22);
      // La difficulté vient ensuite du temps : 1,2 s au niveau 1, 0,1 s de moins par niveau,
      // jamais sous 0,3 s.
      const showTime = (l) => Math.max(300, 1200 - 100 * (l - 1));

      const hint = () => api.hint({ text: `Niveau ${level}`, grid: { n: size, targets: [...targets], found: [...found] } });

      function round() {
        size = sizeFor(level);
        misses = 0;
        found = new Set();
        targets = new Set(shuffle([...Array(size * size).keys()]).slice(0, tilesFor(level)));
        phase = 'show';
        rootEl.innerHTML = `
          <div class="task-center">
            <p class="task-kicker vm-stats">Niveau ${level}, ${targets.size} cases, ${lives} vie${lives > 1 ? 's' : ''}</p>
            <div class="vm-grid" style="--n:${size}" role="group" aria-label="Grille de ${size} sur ${size}">
              ${[...Array(size * size).keys()].map((i) => `
                <button type="button" class="vm-cell${targets.has(i) ? ' is-lit' : ''}" data-i="${i}" disabled
                  aria-label="Case ${Math.floor(i / size) + 1}, ${(i % size) + 1}"></button>`).join('')}
            </div>
          </div>`;
        api.instr(`Retenez les ${targets.size} cases allumées.`);
        hint();
        later(() => {
          phase = 'input';
          rootEl.querySelectorAll('.vm-cell').forEach((c) => { c.classList.remove('is-lit'); c.disabled = false; });
          api.instr(`Cliquez les ${targets.size} cases. ${MISSES} erreurs et vous perdez une vie.`);
          const first = rootEl.querySelector('.vm-cell');
          if (first) first.focus({ preventScroll: true });
        }, showTime(level));
      }

      function tap(cell) {
        if (phase !== 'input' || cell.classList.contains('is-ok') || cell.classList.contains('is-bad')) return;
        const i = Number(cell.dataset.i);
        if (targets.has(i)) {
          cell.classList.add('is-ok');
          found.add(i);
          hint();
          if (found.size === targets.size) {
            phase = 'wait';
            done = level;
            level += 1;
            later(round, 650);
          }
          return;
        }
        cell.classList.add('is-bad');
        misses += 1;
        if (misses < MISSES) return;
        phase = 'wait';
        lives -= 1;
        // On montre ce qu'il fallait trouver avant de passer à la suite.
        rootEl.querySelectorAll('.vm-cell').forEach((c) => {
          if (targets.has(Number(c.dataset.i)) && !c.classList.contains('is-ok')) c.classList.add('is-missed');
        });
        if (lives <= 0) return later(end, 900);
        later(round, 1100);
      }

      function end() {
        phase = 'over';
        const score = Math.round(clamp(done / TOP, 0, 1) * 100);
        rootEl.querySelectorAll('.vm-cell').forEach((c) => { c.disabled = true; });
        const stats = rootEl.querySelector('.vm-stats');
        if (stats) stats.textContent = 'Plus de vie';
        api.finish({
          score,
          text: done
            ? `<span class="hit">${done} niveau${done > 1 ? 'x' : ''} réussi${done > 1 ? 's' : ''}</span>, jusqu’à ${tilesFor(done)} cases.`
            : 'Aucun niveau réussi.',
        });
      }

      rootEl.addEventListener('click', (e) => {
        const cell = e.target.closest('.vm-cell');
        if (cell) tap(cell);
      });
      round();
      return { stop() { timers.forEach(clearTimeout); timers = []; } };
    },
  };

  /* ------------------------------------------------------------------ */
  /* Courbe en cloche du bilan : où tombe le score parmi des valeurs courantes.
     Elle est illustrative, pas mesurée, et la légende le dit. */
  function bellCurve({ value, mean, sd, band, lo, hi, label }) {
    const Wc = 560, Hc = 250, x0 = 40, x1 = 520, base = 200, top = 40;
    const xOf = (v) => x0 + (clamp(v, lo, hi) - lo) / (hi - lo) * (x1 - x0);
    const yOf = (v) => base - (base - top) * Math.exp(-((v - mean) ** 2) / (2 * sd * sd));
    const steps = 120;
    let d = '';
    for (let i = 0; i <= steps; i++) {
      const v = lo + (hi - lo) * i / steps;
      d += `${i ? 'L' : 'M'}${xOf(v).toFixed(1)} ${yOf(v).toFixed(1)}`;
    }
    const bx0 = xOf(band[0]), bx1 = xOf(band[1]);
    const mx = xOf(value), my = yOf(clamp(value, lo, hi));
    const side = mx > x1 - 40 ? -1 : 1;
    return `
      <figure class="bell">
        <svg viewBox="0 0 ${Wc} ${Hc}" role="img" aria-label="Votre score, ${value}, placé sur une courbe en cloche. Repère entre ${band[0]} et ${band[1]}.">
          <rect class="bell-band" x="${bx0}" y="${top - 12}" width="${bx1 - bx0}" height="${base - top + 12}"/>
          <line class="bell-axis" x1="${x0 - 20}" y1="${base}" x2="${x1 + 20}" y2="${base}"/>
          <path class="bell-curve" d="${d}"/>
          <line class="bell-drop" x1="${mx}" y1="${my}" x2="${mx}" y2="${base}"/>
          <circle class="bell-dot" cx="${mx}" cy="${my}" r="6"/>
          <text class="bell-value" x="${mx + 12 * side}" y="${my - 8}" text-anchor="${side > 0 ? 'start' : 'end'}">${value}</text>
          <path class="bell-brace" d="M${bx0} ${base + 8}v6H${bx1}v-6"/>
          <text class="bell-band-label" x="${(bx0 + bx1) / 2}" y="${base + 34}" text-anchor="middle">Repère (${band[0]}–${band[1]})</text>
          <text class="bell-end" x="${x0 - 20}" y="${base + 34}">Plus bas</text>
          <text class="bell-end" x="${x1 + 20}" y="${base + 34}" text-anchor="end">Plus haut</text>
        </svg>
        <figcaption>${label}</figcaption>
      </figure>`;
  }

  /* ------------------------------------------------------------------ */
  const ordre = {
    id: 'ordre',
    kind: 'task',
    family: 'mind',
    seconds: 60,
    name: 'L’ordre',
    blurb: 'Des nombres éparpillés sur une grille. Retenez leur place, puis cliquez-les dans l’ordre.',
    instruction: 'Retenez où sont les nombres, puis cliquez sur 1 pour les cacher.',
    icon: ICON('<rect x="3" y="7" width="26" height="18" rx="2"/><path d="M8 12.5l1.6-1V17"/><path d="M19 12h3.2l-2 2.2a1.8 1.8 0 1 1-1.5 2.9"/><rect x="12" y="18" width="4" height="4" rx=".8" fill="currentColor"/>'),
    start(rootEl, api) {
      const COLS = 8, ROWS = 5;   // 40 places, de quoi loger le plafond
      const FIRST = 4;            // nombres au premier niveau
      const TOP = 16;             // longueur qui vaut 100 points
      const LIMIT = 24;           // plafond : au-delà, la grille devient illisible
      const LIVES = 3;
      // Une erreur coûte une vie mais ne raccourcit pas la suite : on rejoue la même longueur,
      // sur une nouvelle disposition. Pas de chrono pour mémoriser : cliquer sur 1 lance la manche.
      let n = FIRST, best = 0, lives = LIVES, next = 1, phase = 'show';
      let spots = [];             // spots[k] = case du nombre k + 1
      let timers = [];
      const later = (fn, ms) => timers.push(setTimeout(fn, ms));
      const cellOf = (k) => rootEl.querySelector(`.seq-cell[data-n="${k}"]`);

      const hint = () => api.hint({
        text: `${n} nombres`,
        seq: { cols: COLS, rows: ROWS, cells: spots.map((i, k) => [i, k + 1]), next },
      });

      function round() {
        spots = shuffle([...Array(COLS * ROWS).keys()]).slice(0, n);
        const at = new Map(spots.map((i, k) => [i, k + 1]));
        next = 1;
        phase = 'show';
        rootEl.innerHTML = `
          <div class="task-center">
            <p class="task-kicker seq-stats">${n} nombres, ${lives} vie${lives > 1 ? 's' : ''}</p>
            <div class="seq-grid" style="--cols:${COLS};--rows:${ROWS}" role="group" aria-label="Grille de ${n} nombres">
              ${[...Array(COLS * ROWS).keys()].map((i) => at.has(i)
                ? `<button type="button" class="seq-cell" data-n="${at.get(i)}" aria-label="${at.get(i)}">${at.get(i)}</button>`
                : '<span class="seq-gap"></span>').join('')}
            </div>
          </div>`;
        api.instr('Prenez votre temps, puis cliquez sur 1&nbsp;: les autres nombres se cachent.');
        hint();
      }

      function tap(cell) {
        if (phase !== 'show' && phase !== 'input') return;
        if (cell.classList.contains('is-ok')) return;
        const k = Number(cell.dataset.n);
        // Pendant la mémorisation, seul le 1 réagit : un clic égaré ne coûte rien.
        if (phase === 'show' && k !== 1) return;
        if (k === next) {
          if (phase === 'show') {
            phase = 'input';
            rootEl.querySelectorAll('.seq-cell').forEach((c) => {
              c.classList.add('is-masked');
              c.setAttribute('aria-label', 'Case cachée');
            });
            api.instr(`Cliquez les cases dans l’ordre, de 1 à ${n}.`);
          }
          cell.classList.add('is-ok');
          next += 1;
          hint();
          if (next > n) {
            phase = 'wait';
            best = n;
            if (n >= LIMIT) return later(end, 600);
            n += 1;
            later(round, 650);
          }
          return;
        }
        // Mauvaise case : on dévoile tout, l'erreur en rose, puis on rejoue ou on s'arrête.
        phase = 'wait';
        lives -= 1;
        cell.classList.add('is-bad');
        rootEl.querySelectorAll('.seq-cell').forEach((c) => {
          c.classList.remove('is-masked');
          c.setAttribute('aria-label', c.dataset.n);
          if (!c.classList.contains('is-ok') && c !== cell) c.classList.add('is-missed');
        });
        const target = cellOf(next);
        if (target) target.classList.add('is-expected');
        const stats = rootEl.querySelector('.seq-stats');
        if (stats) stats.textContent = lives > 0 ? `Raté : il fallait le ${next}. Plus que ${lives} vie${lives > 1 ? 's' : ''}.` : `Raté : il fallait le ${next}.`;
        if (lives <= 0) return later(end, 1400);
        later(round, 1600);
      }

      function end() {
        phase = 'over';
        // 4 nombres réussis : 8 points ; 16 et plus : 100.
        const score = best < FIRST ? 0 : Math.round(clamp((best - FIRST + 1) / (TOP - FIRST + 1), 0, 1) * 100);
        rootEl.innerHTML = `
          <div class="task-center">
            <p class="task-kicker">${best >= LIMIT ? 'Plafond atteint' : 'Plus de vie'}</p>
            ${bellCurve({
              value: best, mean: 7, sd: 2.2, band: [5, 9], lo: 0, hi: 18,
              label: 'Courbe illustrative&nbsp;: le repère situe l’empan courant de la mémoire immédiate (7 ± 2), pas une mesure des scores des joueurs.',
            })}
          </div>`;
        api.finish({
          score,
          text: best
            ? `Vous avez remis <span class="hit">${best} nombres</span> dans l’ordre.`
            : `La première suite de ${FIRST} nombres n’a pas été retrouvée.`,
        });
      }

      rootEl.addEventListener('click', (e) => {
        const cell = e.target.closest('.seq-cell');
        if (cell) tap(cell);
      });
      round();
      return { stop() { timers.forEach(clearTimeout); timers = []; } };
    },
  };

  /* ------------------------------------------------------------------ */
  for (const g of G.games) {
    if (!g.family) g.family = 'eye';
    if (!g.seconds) g.seconds = g.id === 'correlation' ? 10 : 8;
  }
  for (const t of [chiffres, cases, ordre]) {
    t.practiceRounds = 1;
    G.games.push(t);
    G.byId[t.id] = t;
  }
})(window);
