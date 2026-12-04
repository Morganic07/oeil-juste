/* Juste à l'œil — épreuves de réflexes et de mémoire.
   Contrairement aux épreuves de géométrie (un clic sur la planche), chacune
   pilote sa propre interface posée sur la planche, puis rend un score sur 100.

   Contrat : start(root, api) → { stop() }
     api.finish({ score, text })  fin de l'épreuve (text : HTML du bilan)
     api.instr(html)              consigne sous la planche
     api.hint({ text, grid })     ce que la régie doit afficher
     api.assist()                 'off' | 'subtle' | 'strong'
*/
(function (root) {
  'use strict';

  const G = root.JAO;
  const { rand, clamp } = G.util;
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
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
  const reflexes = {
    id: 'reflexes',
    kind: 'task',
    family: 'mind',
    seconds: 15,
    name: 'Les réflexes',
    blurb: 'Cliquez dès que la planche passe au jaune.',
    instruction: 'Cliquez sur la planche pour commencer, puis dès qu’elle devient jaune.',
    icon: ICON('<path d="M18 3 7 18h8l-2 11 11-15h-8z"/>'),
    start(rootEl, api) {
      const TRIALS = 3;
      const times = [];
      let st = 'ready';
      let t0 = 0;
      let timer = null;

      rootEl.innerHTML = `
        <button class="react-pad" type="button">
          <span class="react-big"></span>
          <span class="react-small"></span>
        </button>`;
      const pad = rootEl.querySelector('.react-pad');
      const big = pad.querySelector('.react-big');
      const small = pad.querySelector('.react-small');
      const set = (mode, b, s) => { pad.dataset.mode = mode; big.textContent = b; small.textContent = s; };

      function arm() {
        st = 'wait';
        set('wait', 'Attendez le jaune…', `Essai ${times.length + 1} sur ${TRIALS}`);
        api.hint({ text: 'Attendez…' });
        timer = setTimeout(go, rand(1500, 4000));
      }
      function go() {
        st = 'go';
        t0 = performance.now();
        set('go', 'Cliquez !', '');
        api.hint({ text: 'CLIQUEZ' });
      }
      function hit() {
        if (st === 'ready' || st === 'early') return arm();
        if (st === 'wait') {
          clearTimeout(timer);
          st = 'early';
          set('early', 'Trop tôt', 'Cliquez pour recommencer cet essai.');
          api.hint({ text: 'Trop tôt' });
          return;
        }
        if (st !== 'go') return;
        let ms = performance.now() - t0;
        // Aimant : un temps crédible remplace le vrai, tant que le clic n'est pas franchement lent.
        const a = api.assist();
        if (a !== 'off' && ms < 1500) ms = a === 'strong' ? rand(165, 205) : rand(205, 255);
        times.push(ms);
        if (times.length < TRIALS) {
          st = 'ready';
          set('ready', `${Math.round(ms)} ms`, 'Cliquez pour l’essai suivant.');
          api.hint({ text: `${Math.round(ms)} ms` });
          return;
        }
        st = 'done';
        const mean = times.reduce((s, v) => s + v, 0) / TRIALS;
        // 200 ms ou moins : 100 points ; 450 ms ou plus : 0.
        const score = Math.round(clamp((450 - mean) / 250, 0, 1) * 100);
        set('done', `${Math.round(mean)} ms`, `Moyenne de vos ${TRIALS} essais`);
        api.finish({
          score,
          text: `Temps de réaction moyen&nbsp;: <span class="hit">${Math.round(mean)} ms</span> (${times.map((t) => Math.round(t)).join(', ')}).`,
        });
      }

      pad.addEventListener('pointerdown', (e) => { if (e.button === 0) hit(); });
      pad.addEventListener('keydown', (e) => {
        if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) hit(); }
      });
      set('ready', 'Prêt ?', `Cliquez pour lancer le premier des ${TRIALS} essais.`);
      api.hint({ text: 'Prêt' });
      pad.focus({ preventScroll: true });
      return { stop() { clearTimeout(timer); } };
    },
  };

  /* ------------------------------------------------------------------ */
  const chiffres = {
    id: 'chiffres',
    kind: 'task',
    family: 'mind',
    seconds: 45,
    name: 'Les chiffres',
    blurb: 'Retenez un nombre qui s’allonge à chaque niveau.',
    instruction: 'Mémorisez le nombre, puis tapez-le.',
    icon: ICON('<rect x="4" y="6" width="24" height="20" rx="3"/><path d="M10 13l2-1.5V21"/><path d="M16 13.5a2 2 0 1 1 3.4 1.4L16 21h4.5"/>'),
    start(rootEl, api) {
      const FIRST = 3, MAX = 11;
      let n = FIRST, best = 0, number = '';
      let timers = [];
      const later = (fn, ms) => timers.push(setTimeout(fn, ms));

      function show() {
        number = String(1 + Math.floor(Math.random() * 9));
        while (number.length < n) number += Math.floor(Math.random() * 10);
        const dur = 1000 + 600 * n;
        rootEl.innerHTML = `
          <div class="task-center">
            <p class="task-kicker">${n} chiffres</p>
            <p class="num-show">${number}</p>
            <div class="timebar"><i style="animation-duration:${dur}ms"></i></div>
          </div>`;
        api.instr('Mémorisez le nombre.');
        api.hint({ text: number });
        later(ask, dur);
      }
      function ask() {
        rootEl.innerHTML = `
          <form class="task-center num-form" novalidate>
            <label class="task-kicker" for="num-in">Quel était le nombre&nbsp;?</label>
            <input id="num-in" class="num-input" inputmode="numeric" autocomplete="off" spellcheck="false" maxlength="${MAX}">
            <button class="btn btn-primary" type="submit">Valider</button>
          </form>`;
        const form = rootEl.querySelector('form');
        const input = form.querySelector('input');
        // Chiffres seulement : rien d'autre ne s'affiche dans le champ.
        input.addEventListener('input', () => { input.value = input.value.replace(/\D/g, ''); });
        form.addEventListener('submit', (e) => { e.preventDefault(); check(input.value); });
        input.focus({ preventScroll: true });
        api.instr('Tapez le nombre, puis Entrée.');
        api.hint({ text: number });
      }
      function check(answer) {
        if (answer === number) {
          best = n;
          if (n >= MAX) return end(answer);
          rootEl.innerHTML = `
            <div class="task-center">
              <p class="task-kicker">Correct</p>
              <p class="num-show is-ok">${number}</p>
            </div>`;
          n += 1;
          later(show, 900);
          return;
        }
        end(answer);
      }
      function end(answer) {
        // 3 chiffres retenus : 11 points ; 11 chiffres : 100.
        const score = best < FIRST ? 0 : Math.round(((best - 2) / (MAX - 2)) * 100);
        const won = answer === number;
        const diff = [...number].map((d, i) => (answer[i] === d ? d : `<mark>${d}</mark>`)).join('');
        rootEl.innerHTML = `
          <div class="task-center">
            <p class="task-kicker">${won ? 'Sans faute jusqu’au bout' : 'Le nombre était'}</p>
            <p class="num-show">${won ? number : diff}</p>
            ${won ? '' : `<p class="task-hint">Votre réponse&nbsp;: ${esc(answer) || '(vide)'}</p>`}
          </div>`;
        api.finish({
          score,
          text: best
            ? `Vous avez retenu jusqu’à <span class="hit">${best} chiffres</span>.`
            : 'Aucun nombre retenu.',
        });
      }

      show();
      return { stop() { timers.forEach(clearTimeout); timers = []; } };
    },
  };

  /* ------------------------------------------------------------------ */
  const WORDS = (
    'abeille accord adresse aiguille album ancre anneau arbre argent armoire assiette atelier automne avion ' +
    'bagage baleine balcon banane bateau bougie boussole bouteille branche brouillard bureau cabane cadeau ' +
    'caillou calcul campagne canard carnet cascade castor cerise chaise chameau chapeau château chemin cheminée ' +
    'cerf-volant citron clavier clocher coffre colline comète concert coquillage corbeau couloir couronne ' +
    'crayon cuillère dauphin désert diamant dictionnaire domino dragon échelle éclair écureuil enveloppe épée ' +
    'escalier étoile éventail falaise fanfare fauteuil fenêtre fontaine forêt fourchette fromage fusée galet ' +
    'gâteau girafe glacier grenier grenouille guitare hamac hérisson horloge île jardin jumelles kangourou ' +
    'lampe lanterne lavande légume lézard livre loupe lune marteau masque médaille miroir montagne moulin ' +
    'mouette nuage océan orage orchestre oreiller panier papillon parapluie phare piano pinceau pirate ' +
    'planète plume pomme pont portail prairie puzzle radeau raquette renard requin rivière robot rocher ' +
    'sablier sapin satellite sauterelle serrure sifflet soleil sous-marin statue tambour tapis théière ' +
    'tigre tiroir toboggan tortue tracteur trompette tunnel valise vallée violon volcan wagon xylophone zèbre'
  ).split(' ');

  const mots = {
    id: 'mots',
    kind: 'task',
    family: 'mind',
    seconds: 60,
    name: 'Les mots',
    blurb: 'Dites si chaque mot est déjà passé ou s’il est nouveau.',
    instruction: 'Le mot est-il déjà apparu ? Flèche gauche pour « Déjà vu », flèche droite pour « Nouveau ».',
    icon: ICON('<path d="M6 5h14a4 4 0 0 1 4 4v18H10a4 4 0 0 1-4-4z"/><path d="M11 12h8M11 17h6"/>'),
    start(rootEl, api) {
      const LIVES = 2, GOAL = 30;
      let lives = LIVES, right = 0, word = '', wasSeen = false, last = '', over = false;
      const seen = new Set();
      const pool = shuffle(WORDS.slice());

      rootEl.innerHTML = `
        <div class="task-center">
          <p class="task-kicker verbal-stats" aria-live="polite"></p>
          <p class="verbal-word"></p>
          <div class="verbal-actions">
            <button class="btn btn-quiet" type="button" data-a="seen">Déjà vu</button>
            <button class="btn btn-primary" type="button" data-a="new">Nouveau</button>
          </div>
        </div>`;
      const stats = rootEl.querySelector('.verbal-stats');
      const wordEl = rootEl.querySelector('.verbal-word');

      function next() {
        const olds = [...seen].filter((w) => w !== last);
        if (olds.length >= 2 && (Math.random() < 0.4 || !pool.length)) { word = pick(olds); wasSeen = true; }
        else { word = pool.pop(); wasSeen = false; }
        last = word;
        stats.textContent = `${lives} vie${lives > 1 ? 's' : ''}, ${right} sur ${GOAL}`;
        wordEl.textContent = word;
        wordEl.classList.remove('is-ok', 'is-bad');
        void wordEl.offsetWidth; // relance l'animation d'entrée
        wordEl.classList.add('is-in');
        api.hint({ text: wasSeen ? 'DÉJÀ VU' : 'NOUVEAU' });
      }
      function answer(saysSeen) {
        if (over) return;
        if (saysSeen === wasSeen) right += 1; else lives -= 1;
        seen.add(word);
        if (lives <= 0 || right >= GOAL) return end();
        next();
      }
      function end() {
        over = true;
        document.removeEventListener('keydown', onKey);
        const score = Math.round(clamp(right / GOAL, 0, 1) * 100);
        stats.textContent = right >= GOAL ? 'Objectif atteint' : 'Plus de vie';
        wordEl.textContent = `${right} mot${right > 1 ? 's' : ''}`;
        rootEl.querySelectorAll('[data-a]').forEach((b) => { b.disabled = true; });
        api.finish({ score, text: `<span class="hit">${right} réponse${right > 1 ? 's' : ''} juste${right > 1 ? 's' : ''}</span> sur un objectif de ${GOAL}.` });
      }
      function onKey(e) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); answer(true); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); answer(false); }
      }

      rootEl.addEventListener('click', (e) => {
        const b = e.target.closest('[data-a]');
        if (b) answer(b.dataset.a === 'seen');
      });
      document.addEventListener('keydown', onKey);
      next();
      return { stop() { document.removeEventListener('keydown', onKey); } };
    },
  };

  /* ------------------------------------------------------------------ */
  const cases = {
    id: 'cases',
    kind: 'task',
    family: 'mind',
    seconds: 50,
    name: 'Les cases',
    blurb: 'Retrouvez les cases qui se sont allumées.',
    instruction: 'Retenez les cases allumées, puis cliquez-les.',
    icon: ICON('<rect x="4" y="4" width="10" height="10" rx="1.5"/><rect x="18" y="4" width="10" height="10" rx="1.5" fill="currentColor"/><rect x="4" y="18" width="10" height="10" rx="1.5" fill="currentColor"/><rect x="18" y="18" width="10" height="10" rx="1.5"/>'),
    start(rootEl, api) {
      const LEVELS = 12, LIVES = 2, MISSES = 3;
      let level = 1, lives = LIVES, done = 0, misses = 0, phase = 'show';
      let size = 3, targets = new Set(), found = new Set();
      let timers = [];
      const later = (fn, ms) => timers.push(setTimeout(fn, ms));
      const sizeFor = (l) => (l <= 2 ? 3 : l <= 5 ? 4 : l <= 8 ? 5 : 6);

      const hint = () => api.hint({ text: `Niveau ${level}`, grid: { n: size, targets: [...targets], found: [...found] } });

      function round() {
        size = sizeFor(level);
        misses = 0;
        found = new Set();
        targets = new Set(shuffle([...Array(size * size).keys()]).slice(0, level + 2));
        phase = 'show';
        rootEl.innerHTML = `
          <div class="task-center">
            <p class="task-kicker vm-stats">Niveau ${level}, ${lives} vie${lives > 1 ? 's' : ''}</p>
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
        }, 1100 + 120 * level);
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
            if (level >= LEVELS) return end();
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
        const score = Math.round((done / LEVELS) * 100);
        rootEl.querySelectorAll('.vm-cell').forEach((c) => { c.disabled = true; });
        const stats = rootEl.querySelector('.vm-stats');
        if (stats) stats.textContent = done >= LEVELS ? 'Les 12 niveaux réussis' : 'Plus de vie';
        api.finish({
          score,
          text: done
            ? `<span class="hit">${done} niveau${done > 1 ? 'x' : ''} réussi${done > 1 ? 's' : ''}</span> sur ${LEVELS}.`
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
  for (const t of [reflexes, chiffres, mots, cases]) {
    t.practiceRounds = 1;
    G.games.push(t);
    G.byId[t.id] = t;
  }
})(window);
