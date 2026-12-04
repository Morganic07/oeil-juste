/* Juste à l'œil — épreuves de mémoire.
   Contrairement aux épreuves de géométrie (un clic sur la planche), chacune
   pilote sa propre interface posée sur la planche, puis rend un score sur 100.
   Les deux démarrent directement à un niveau difficile et montent d'un cran à
   chaque réussite, sans plafond : on joue jusqu'à l'erreur.

   Contrat : start(root, api) → { stop() }
     api.finish({ score, text })  fin de l'épreuve (text : HTML du bilan)
     api.instr(html)              consigne sous la planche
     api.hint({ text, grid })     ce que la régie doit afficher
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
    blurb: 'Une grille qui grandit à chaque niveau s’allume moins d’une seconde. Retrouvez les cases.',
    instruction: 'Retenez les cases allumées, puis cliquez-les.',
    icon: ICON('<rect x="4" y="4" width="10" height="10" rx="1.5"/><rect x="18" y="4" width="10" height="10" rx="1.5" fill="currentColor"/><rect x="4" y="18" width="10" height="10" rx="1.5" fill="currentColor"/><rect x="18" y="18" width="10" height="10" rx="1.5"/>'),
    start(rootEl, api) {
      const TOP = 7;        // niveaux réussis qui valent 100 points (la grille 12×12 comprise)
      const LIVES = 2, MISSES = 3;
      const MAX_SIZE = 12;
      let level = 1, lives = LIVES, done = 0, misses = 0, phase = 'show';
      let size = 6, targets = new Set(), found = new Set();
      let timers = [];
      const later = (fn, ms) => timers.push(setTimeout(fn, ms));
      // La grille gagne une ligne et une colonne à chaque niveau : 6×6, 7×7… jusqu'à 12×12.
      const sizeFor = (l) => Math.min(MAX_SIZE, 5 + l);
      // Le nombre de cases suit la surface, pour que la grille ne paraisse jamais vide :
      // environ 22 % des cases (8 sur 6×6, 14 sur 8×8, 32 sur 12×12). Une fois la grille
      // à sa taille maximale, la proportion monte de 2 points par niveau, jusqu'à 40 %.
      const densityFor = (l) => (l <= MAX_SIZE - 5 ? 0.22 : Math.min(0.4, 0.22 + 0.02 * (l - (MAX_SIZE - 5))));
      const tilesFor = (l) => Math.round(sizeFor(l) ** 2 * densityFor(l));
      // Temps d'affichage proportionnel au nombre de cases : 0,9 s pour 8 cases, 1,7 s pour 32.
      const showTime = (l) => Math.min(1800, 600 + 35 * tilesFor(l));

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
  for (const g of G.games) {
    if (!g.family) g.family = 'eye';
    if (!g.seconds) g.seconds = g.id === 'correlation' ? 10 : 8;
  }
  for (const t of [chiffres, cases]) {
    t.practiceRounds = 1;
    G.games.push(t);
    G.byId[t.id] = t;
  }
})(window);
