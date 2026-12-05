/* L'œil juste — épreuves de mémoire.
   Contrairement aux épreuves de géométrie (un clic sur la planche), chacune
   pilote sa propre interface posée sur la planche, puis rend un score sur 100.
   Chacune se joue en un nombre fixe d'essais, sans vies : un essai réussi monte
   d'un cran, un essai raté rejoue la même longueur.

   Contrat : start(root, api, opts) → { stop() }
     api.finish({ score, text })  fin de l'épreuve (text : HTML du bilan)
     api.instr(html)              consigne sous la planche
     api.hint({ text, grid, seq }) ce que la régie doit afficher
     api.assist()                 'off' | 'on'
     opts                         { start, limit, time, tries }, réglés à l'accueil (voir « options »)

   Réglages communs aux trois épreuves :
     start  incrémentation minimum : éléments à retenir au premier essai
     limit  incrémentation maximum : le plafond, qui vaut 100 points ; on y reste ensuite
     time   temps de réflexion, en secondes : durée d'affichage au premier essai
     tries  nombre d'essais de la partie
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

  // Barème relatif : réussir le niveau de départ rapporte une part, atteindre le plafond 100.
  const ladderScore = (best, start, limit) =>
    best < start ? 0 : Math.round(clamp((best - start + 1) / (limit - start + 1), 0, 1) * 100);
  const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;
  const fmtSec = (s) => `${String(Math.round(s * 10) / 10).replace('.', ',')} s`;
  // Nombre d'essais joués, réussis ou non : il n'y a pas de vies, la partie dure toujours autant.
  // Un essai réussi ajoute un élément au suivant ; un essai raté rejoue la même longueur.
  const TRIES = { key: 'tries', label: 'Essais', min: 1, max: 20, step: 1, def: 5, fmt: (v) => plural(v, 'essai') };
  const tryLabel = (t, total) => `Essai ${t + 1} sur ${total}`;

  /* ------------------------------------------------------------------ */
  const chiffres = {
    id: 'chiffres',
    kind: 'task',
    family: 'mind',
    seconds: (o) => o.tries * (o.time + 6),
    name: 'Les chiffres',
    blurb: 'Retenez un nombre affiché quelques secondes, puis un chiffre de plus à chaque réussite.',
    instruction: 'Mémorisez le nombre, puis tapez-le.',
    icon: ICON('<rect x="4" y="6" width="24" height="20" rx="3"/><path d="M10 13l2-1.5V21"/><path d="M16 13.5a2 2 0 1 1 3.4 1.4L16 21h4.5"/>'),
    // 40 chiffres : au-delà, le nombre ne tient plus sur la planche.
    options: [
      { key: 'start', label: 'Incrémentation minimum', min: 3, max: 40, step: 1, def: 10, fmt: (v) => plural(v, 'chiffre') },
      { key: 'limit', label: 'Incrémentation maximum', min: 3, max: 40, step: 1, def: 18, fmt: (v) => plural(v, 'chiffre') },
      { key: 'time', label: 'Temps de réflexion', min: 1, max: 15, step: 0.5, def: 3.5, fmt: fmtSec },
      TRIES,
    ],
    optionsNote: 'Le temps de réflexion vaut pour le premier nombre ; chaque chiffre ajouté donne 0,2 s de plus.',
    start(rootEl, api, opts) {
      const FIRST = opts.start;  // longueur de départ
      const LIMIT = opts.limit;  // plafond : 100 points ; on y reste pour les essais suivants
      let n = FIRST, best = 0, good = 0, t = 0, number = '';
      let timers = [];
      const later = (fn, ms) => timers.push(setTimeout(fn, ms));
      // Temps réglé pour le premier nombre ; chaque chiffre en plus ajoute 0,2 s.
      const showTime = (len) => Math.round(opts.time * 1000 + 200 * (len - FIRST));
      // Lecture par paquets de 3, comme un numéro de téléphone.
      const grouped = (s) => s.replace(/(\d{3})(?=\d)/g, '$1 ');

      function show() {
        number = String(1 + Math.floor(Math.random() * 9));
        while (number.length < n) number += Math.floor(Math.random() * 10);
        const dur = showTime(n);
        rootEl.innerHTML = `
          <div class="task-center">
            <p class="task-kicker">${tryLabel(t, opts.tries)} · ${n} chiffres, ${(dur / 1000).toFixed(1).replace('.', ',')} s</p>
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
      // Le nombre affiché après la réponse : en jaune s'il est juste, chiffres ratés soulignés sinon.
      function verdictHtml(answer, ok, kicker) {
        const diff = [...number].map((d, i) => (answer[i] === d ? d : `<mark>${d}</mark>`)).join('');
        return `
          <div class="task-center">
            <p class="task-kicker">${kicker}</p>
            <p class="num-show${ok ? ' is-ok' : ''}">${ok ? grouped(number) : diff}</p>
            ${ok ? '' : `<p class="task-hint">Votre réponse&nbsp;: ${esc(answer) || '(vide)'}</p>`}
          </div>`;
      }
      function check(answer) {
        const ok = answer === number;
        if (ok) { best = Math.max(best, n); good += 1; }
        t += 1;
        if (t >= opts.tries) return end(answer, ok);
        const nextN = ok ? Math.min(n + 1, LIMIT) : n;
        const kicker = ok
          ? (nextN > n ? `Correct, on passe à ${nextN} chiffres` : 'Correct, plafond atteint')
          : `Raté, on rejoue ${n} chiffres`;
        rootEl.innerHTML = verdictHtml(answer, ok, kicker);
        n = nextN;
        later(show, ok ? 900 : 2000);
      }
      function end(answer, ok) {
        // Avec les réglages par défaut (10 à 18) : 10 chiffres retenus, 11 points ; 18, 100.
        const score = ladderScore(best, FIRST, LIMIT);
        rootEl.innerHTML = verdictHtml(answer, ok, `${ok ? 'Correct' : 'Raté'} · fin des ${plural(opts.tries, 'essai')}`);
        const tally = `${good} essai${good > 1 ? 's' : ''} réussi${good > 1 ? 's' : ''} sur ${opts.tries}`;
        api.finish({
          score,
          text: best
            ? `Vous avez retenu jusqu’à <span class="hit">${best} chiffres</span> (${tally}).`
            : `Aucun nombre de ${FIRST} chiffres retenu en ${plural(opts.tries, 'essai')}.`,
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
    seconds: (o) => o.tries * (o.time + 6),
    name: 'Les cases',
    blurb: 'Des cases s’allument, une de plus et un peu moins longtemps à chaque niveau. Retrouvez-les.',
    instruction: 'Retenez les cases allumées, puis cliquez-les.',
    icon: ICON('<rect x="4" y="4" width="10" height="10" rx="1.5"/><rect x="18" y="4" width="10" height="10" rx="1.5" fill="currentColor"/><rect x="4" y="18" width="10" height="10" rx="1.5" fill="currentColor"/><rect x="18" y="18" width="10" height="10" rx="1.5"/>'),
    // 30 cases au plus : sur la grille de 8×8, presque une sur deux est allumée.
    options: [
      { key: 'start', label: 'Incrémentation minimum', min: 2, max: 30, step: 1, def: 6, fmt: (v) => plural(v, 'case') },
      { key: 'limit', label: 'Incrémentation maximum', min: 2, max: 30, step: 1, def: 14, fmt: (v) => plural(v, 'case') },
      { key: 'time', label: 'Temps de réflexion', min: 0.3, max: 5, step: 0.1, def: 1.2, fmt: fmtSec },
      TRIES,
    ],
    optionsNote: 'Le temps de réflexion vaut pour le premier niveau ; il perd 0,1 s à chaque niveau, sans descendre sous 0,3 s. Trois clics faux font perdre l’essai.',
    start(rootEl, api, opts) {
      const MISSES = 3;
      const MIN_SIZE = 5, MAX_SIZE = 8;
      let level = 1, done = 0, good = 0, t = 0, misses = 0, phase = 'show';
      let size = MIN_SIZE, targets = new Set(), found = new Set();
      let timers = [];
      const later = (fn, ms) => timers.push(setTimeout(fn, ms));
      // Une case de plus par niveau, du minimum au plafond réglés.
      const tilesFor = (l) => Math.min(opts.limit, opts.start + l - 1);
      // La grille suit le nombre de cases pour qu'environ 22 % s'allument :
      // 6 cases sur 5×5, 8 sur 6×6, 11 sur 7×7, 14 et plus sur 8×8.
      const sizeFor = (l) => clamp(Math.round(Math.sqrt(tilesFor(l) / 0.22)), MIN_SIZE, MAX_SIZE);
      // Le temps réglé au niveau 1, puis 0,1 s de moins par niveau, jamais sous 0,3 s.
      const showTime = (l) => Math.max(300, Math.round(opts.time * 1000) - 100 * (l - 1));

      const hint = () => api.hint({ text: `Niveau ${level}`, grid: { n: size, targets: [...targets], found: [...found] } });

      function round() {
        size = sizeFor(level);
        misses = 0;
        found = new Set();
        targets = new Set(shuffle([...Array(size * size).keys()]).slice(0, tilesFor(level)));
        phase = 'show';
        rootEl.innerHTML = `
          <div class="task-center">
            <p class="task-kicker vm-stats">${tryLabel(t, opts.tries)} · ${targets.size} cases</p>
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
          api.instr(`Cliquez les ${targets.size} cases. ${MISSES} erreurs et l’essai est perdu.`);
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
            done = Math.max(done, level);
            good += 1;
            // Au plafond, on y reste : les essais suivants rejouent le même nombre de cases.
            if (tilesFor(level) < opts.limit) level += 1;
            nextTry(650);
          }
          return;
        }
        cell.classList.add('is-bad');
        misses += 1;
        if (misses < MISSES) return;
        phase = 'wait';
        // On montre ce qu'il fallait trouver avant de passer à l'essai suivant, au même niveau.
        rootEl.querySelectorAll('.vm-cell').forEach((c) => {
          if (targets.has(Number(c.dataset.i)) && !c.classList.contains('is-ok')) c.classList.add('is-missed');
        });
        nextTry(1100);
      }

      function nextTry(ms) {
        t += 1;
        later(t >= opts.tries ? end : round, ms);
      }

      function end() {
        phase = 'over';
        // Barème relatif : chaque niveau réussi rapproche du plafond, qui vaut 100.
        const score = ladderScore(done ? tilesFor(done) : 0, opts.start, opts.limit);
        rootEl.querySelectorAll('.vm-cell').forEach((c) => { c.disabled = true; });
        const stats = rootEl.querySelector('.vm-stats');
        if (stats) stats.textContent = `Fin des ${plural(opts.tries, 'essai')}`;
        const tally = `${good} essai${good > 1 ? 's' : ''} réussi${good > 1 ? 's' : ''} sur ${opts.tries}`;
        api.finish({
          score,
          text: done
            ? `Jusqu’à <span class="hit">${tilesFor(done)} cases</span> (${tally}).`
            : `Aucun essai réussi sur ${opts.tries}.`,
        });
      }

      // Écouteur retiré à l'arrêt : #stage sert à toutes les épreuves, il ne doit rien garder de celle-ci.
      const listen = new AbortController();
      rootEl.addEventListener('click', (e) => {
        const cell = e.target.closest('.vm-cell');
        if (cell) tap(cell);
      }, { signal: listen.signal });
      round();
      return { stop() { listen.abort(); timers.forEach(clearTimeout); timers = []; } };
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
    seconds: (o) => o.tries * (o.time + 10),
    name: 'L’ordre',
    blurb: 'Des nombres éparpillés sur une grille. Retenez leur place, puis cliquez-les dans l’ordre.',
    instruction: 'Retenez où sont les nombres, puis cliquez sur 1 pour les cacher.',
    icon: ICON('<rect x="3" y="7" width="26" height="18" rx="2"/><path d="M8 12.5l1.6-1V17"/><path d="M19 12h3.2l-2 2.2a1.8 1.8 0 1 1-1.5 2.9"/><rect x="12" y="18" width="4" height="4" rx=".8" fill="currentColor"/>'),
    // 24 nombres au plus : au-delà, la grille devient illisible.
    options: [
      { key: 'start', label: 'Incrémentation minimum', min: 2, max: 24, step: 1, def: 4, fmt: (v) => plural(v, 'nombre') },
      { key: 'limit', label: 'Incrémentation maximum', min: 2, max: 24, step: 1, def: 16, fmt: (v) => plural(v, 'nombre') },
      { key: 'time', label: 'Temps de réflexion', min: 0, max: 60, step: 1, def: 0, fmt: (v) => (v ? fmtSec(v) : 'Illimité') },
      TRIES,
    ],
    optionsNote: 'Illimité : les nombres restent affichés jusqu’au clic sur 1. Sinon, ils se cachent d’eux-mêmes à la fin du temps, quelle que soit la longueur de la suite.',
    start(rootEl, api, opts) {
      const COLS = 8, ROWS = 5;   // 40 places, de quoi loger le plafond
      const FIRST = opts.start;   // nombres au premier niveau
      const LIMIT = opts.limit;   // plafond : 100 points ; on y reste pour les essais suivants
      // Une erreur fait perdre l'essai mais ne raccourcit pas la suite : on rejoue la même longueur,
      // sur une nouvelle disposition. Cliquer sur 1 cache les nombres ; si un temps de réflexion
      // est réglé, ils se cachent aussi d'eux-mêmes quand il est écoulé.
      let n = FIRST, best = 0, good = 0, t = 0, next = 1, phase = 'show', roundId = 0;
      let spots = [];             // spots[k] = case du nombre k + 1
      let timers = [];
      const later = (fn, ms) => timers.push(setTimeout(fn, ms));
      const cellOf = (k) => rootEl.querySelector(`.seq-cell[data-n="${k}"]`);

      function mask() {
        phase = 'input';
        rootEl.querySelectorAll('.seq-cell').forEach((c) => {
          c.classList.add('is-masked');
          c.setAttribute('aria-label', 'Case cachée');
        });
        const bar = rootEl.querySelector('.timebar');
        if (bar) bar.remove();
        api.instr(`Cliquez les cases dans l’ordre, de 1 à ${n}.`);
      }

      const hint = () => api.hint({
        text: `${n} nombres`,
        seq: { cols: COLS, rows: ROWS, cells: spots.map((i, k) => [i, k + 1]), next },
      });

      function round() {
        spots = shuffle([...Array(COLS * ROWS).keys()]).slice(0, n);
        const at = new Map(spots.map((i, k) => [i, k + 1]));
        next = 1;
        phase = 'show';
        const dur = Math.round(opts.time * 1000);
        rootEl.innerHTML = `
          <div class="task-center">
            <p class="task-kicker seq-stats">${tryLabel(t, opts.tries)} · ${n} nombres${dur ? `, ${fmtSec(opts.time)}` : ''}</p>
            <div class="seq-grid" style="--cols:${COLS};--rows:${ROWS}" role="group" aria-label="Grille de ${n} nombres">
              ${[...Array(COLS * ROWS).keys()].map((i) => at.has(i)
                ? `<button type="button" class="seq-cell" data-n="${at.get(i)}" aria-label="${at.get(i)}">${at.get(i)}</button>`
                : '<span class="seq-gap"></span>').join('')}
            </div>
            ${dur ? `<div class="timebar"><i style="animation-duration:${dur}ms"></i></div>` : ''}
          </div>`;
        api.instr(dur
          ? 'Retenez les nombres&nbsp;: ils se cachent à la fin du temps, ou dès que vous cliquez sur 1.'
          : 'Prenez votre temps, puis cliquez sur 1&nbsp;: les autres nombres se cachent.');
        hint();
        // Ce minuteur ne doit cacher que la grille de sa propre manche.
        const id = ++roundId;
        if (dur) later(() => { if (roundId === id && phase === 'show') mask(); }, dur);
      }

      function tap(cell) {
        if (phase !== 'show' && phase !== 'input') return;
        if (cell.classList.contains('is-ok')) return;
        const k = Number(cell.dataset.n);
        // Pendant la mémorisation, seul le 1 réagit : un clic égaré ne coûte rien.
        if (phase === 'show' && k !== 1) return;
        if (k === next) {
          if (phase === 'show') mask();
          cell.classList.add('is-ok');
          next += 1;
          hint();
          if (next > n) {
            phase = 'wait';
            best = Math.max(best, n);
            good += 1;
            if (n < LIMIT) n += 1;
            nextTry(650);
          }
          return;
        }
        // Mauvaise case : on dévoile tout, l'erreur en rose, puis essai suivant à la même longueur.
        phase = 'wait';
        cell.classList.add('is-bad');
        rootEl.querySelectorAll('.seq-cell').forEach((c) => {
          c.classList.remove('is-masked');
          c.setAttribute('aria-label', c.dataset.n);
          if (!c.classList.contains('is-ok') && c !== cell) c.classList.add('is-missed');
        });
        const target = cellOf(next);
        if (target) target.classList.add('is-expected');
        const stats = rootEl.querySelector('.seq-stats');
        if (stats) stats.textContent = `Raté : il fallait le ${next}.`;
        nextTry(1600);
      }

      function nextTry(ms) {
        t += 1;
        later(t >= opts.tries ? end : round, ms);
      }

      function end() {
        phase = 'over';
        // Avec les réglages par défaut (4 à 16) : 4 nombres réussis, 8 points ; 16, 100.
        const score = ladderScore(best, FIRST, LIMIT);
        const tally = `${good} essai${good > 1 ? 's' : ''} réussi${good > 1 ? 's' : ''} sur ${opts.tries}`;
        rootEl.innerHTML = `
          <div class="task-center">
            <p class="task-kicker">${best >= LIMIT ? 'Plafond atteint' : `Fin des ${plural(opts.tries, 'essai')}`} · ${tally}</p>
            ${bellCurve({
              value: best, mean: 7, sd: 2.2, band: [5, 9], lo: 0, hi: 18,
              label: 'Courbe illustrative&nbsp;: le repère situe l’empan courant de la mémoire immédiate (7 ± 2), pas une mesure des scores des joueurs.',
            })}
          </div>`;
        api.finish({
          score,
          text: best
            ? `Vous avez remis jusqu’à <span class="hit">${best} nombres</span> dans l’ordre (${tally}).`
            : `Aucune suite de ${FIRST} nombres retrouvée en ${plural(opts.tries, 'essai')}.`,
        });
      }

      // Écouteur retiré à l'arrêt : #stage sert à toutes les épreuves, il ne doit rien garder de celle-ci.
      const listen = new AbortController();
      rootEl.addEventListener('click', (e) => {
        const cell = e.target.closest('.seq-cell');
        if (cell) tap(cell);
      }, { signal: listen.signal });
      round();
      return { stop() { listen.abort(); timers.forEach(clearTimeout); timers = []; } };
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
