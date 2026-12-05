(() => {
  'use strict';

  const G = window.JAO;
  const { rand, pt, lerp, dist, clamp, toRad, TAU } = G.util;
  const $ = (s) => document.querySelector(s);

  // Parcours : une manche par épreuve, nombre et choix des épreuves réglables.
  // Entraînement : 3 manches sur une seule épreuve.
  const RUN_ROUNDS = 1;
  const PRACTICE_ROUNDS = 3;
  const COUNT_MIN = 1;
  const COUNT_MAX = 30;
  // Les épreuves de mémoire et de réflexes enchaînent déjà plusieurs essais : une seule manche.
  const rounds = () => (state.mode === 'run' ? RUN_ROUNDS : (current()?.practiceRounds ?? PRACTICE_ROUNDS));
  const isTask = (g) => g && g.kind === 'task';
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const screens = { home: $('#home'), play: $('#play'), results: $('#results') };
  const canvas = $('#board');
  const ctx = canvas.getContext('2d');
  const off = document.createElement('canvas');
  const offCtx = off.getContext('2d');

  const state = {
    mode: null,          // 'run' | 'single'
    queue: [],
    gi: 0,
    round: 0,
    scene: null,
    phase: 'idle',       // 'aim' | 'reveal' | 'idle'
    pointer: null,
    shown: null,
    log: [],             // [{ id, score }] dans l'ordre joué
    last: null,
    loupeT: 1,
    assist: 'off',       // 'off' | 'on'
    noise: null,
    revealAt: 0,         // instant du dernier passage en 'reveal'
  };

  /* ---------- records ---------- */
  const store = {
    read() { try { return JSON.parse(localStorage.getItem('jao.best') || '{}'); } catch { return {}; } },
    write(o) { try { localStorage.setItem('jao.best', JSON.stringify(o)); } catch { /* stockage indisponible */ } },
  };
  let best = store.read();
  if (!best.runs) best.runs = {};

  /* ---------- réglages du parcours ---------- */
  const ALL_IDS = G.games.map((g) => g.id);
  /* Réglages des épreuves. Une épreuve décrit les siens dans « options » ; plusieurs épreuves
     peuvent partager un groupe déclaré dans G.optionGroups (« optionsGroup » : son id).
     Types de réglage :
       nombre (par défaut) { min, max, step, def, fmt }  pas à pas
       'toggle'            { def }                       oui / non
       'multi'             { choices, def }              au moins un choix coché */
  const GROUPS = [
    ...G.games.filter((g) => Array.isArray(g.options) && !g.optionsGroup).map((g) => ({
      id: g.id, title: g.name, icon: g.icon, family: g.family, options: g.options, note: g.optionsNote,
    })),
    ...(G.optionGroups || []),
  ];
  const groupById = Object.fromEntries(GROUPS.map((gr) => [gr.id, gr]));
  const groupIdOf = (g) => g.optionsGroup || (Array.isArray(g.options) ? g.id : null);
  const optOf = (gr, key) => gr.options.find((o) => o.key === key);
  // Ramène une valeur sur la grille du réglage ; l'arrondi au dixième absorbe les erreurs de flottants.
  const snap = (o, v) => clamp(Math.round((Math.round((v - o.min) / o.step) * o.step + o.min) * 10) / 10, o.min, o.max);
  function cleanValue(o, v) {
    if (o.type === 'toggle') return typeof v === 'boolean' ? v : o.def;
    if (o.type === 'multi') {
      const picked = Array.isArray(v) ? o.choices.map((c) => c.value).filter((c) => v.includes(c)) : [];
      return picked.length ? picked : o.def.slice();
    }
    return Number.isFinite(v) ? snap(o, v) : o.def;
  }
  function cleanOpts(gr, raw) {
    const out = {};
    for (const o of gr.options) out[o.key] = cleanValue(o, raw ? raw[o.key] : undefined);
    // Le plafond ne peut pas être sous le départ.
    if (Number.isFinite(out.start) && Number.isFinite(out.limit) && out.start > out.limit) out.limit = out.start;
    return out;
  }
  const isDefault = (o, v) => (o.type === 'multi' ? v.join() === o.def.join() : v === o.def);
  function readSettings() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem('jao.settings') || '{}'); } catch { /* réglages illisibles */ }
    // Un jeu ajouté depuis le dernier réglage (absent de « known ») est coché d'office.
    // Les réglages sans « known » datent de la version à 9 jeux, les 9 premiers de la liste.
    const known = Array.isArray(s.known) ? s.known : (Array.isArray(s.ids) ? ALL_IDS.slice(0, 9) : ALL_IDS);
    const ids = Array.isArray(s.ids)
      ? ALL_IDS.filter((id) => s.ids.includes(id) || !known.includes(id))
      : ALL_IDS.slice();
    const count = Number.isInteger(s.count) ? clamp(s.count, COUNT_MIN, COUNT_MAX) : ALL_IDS.length;
    const opts = Object.fromEntries(GROUPS.map((gr) => [gr.id, cleanOpts(gr, s.opts && s.opts[gr.id])]));
    return { ids: ids.length ? ids : ALL_IDS.slice(), count, opts };
  }
  let settings = readSettings();
  function saveSettings() {
    try {
      localStorage.setItem('jao.settings', JSON.stringify({ ...settings, known: ALL_IDS }));
    } catch { /* stockage indisponible */ }
  }
  // Un record ne se compare qu'à une partie jouée avec les mêmes réglages.
  const runKey = () => `${settings.ids.join(',')}:${settings.count}`;
  const optsFor = (g) => { const id = groupIdOf(g); return id ? settings.opts[id] : undefined; };
  // Durée d'une épreuve : fixe, ou calculée d'après ses réglages (durée du chrono, nombre de pays…).
  const secondsOf = (g) => (typeof g.seconds === 'function' ? g.seconds(optsFor(g)) : g.seconds);

  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  // Ordre tiré au hasard ; au-delà du nombre de jeux cochés, on refait un tour
  // complet avant de répéter, sans jamais enchaîner deux fois le même jeu.
  function buildQueue() {
    const out = [];
    while (out.length < settings.count) {
      const bag = shuffle(settings.ids.slice());
      if (bag.length > 1 && bag[0] === out[out.length - 1]) bag.push(bag.shift());
      out.push(...bag);
    }
    return out.slice(0, settings.count);
  }

  const fmt = (n, unit) => unit === 'r'
    ? n.toFixed(2).replace('.', ',')
    : `${n.toFixed(1).replace('.', ',')}${unit === '°' ? '°' : ' px'}`;
  // Zone parfaite : à ±3 px (ou ±1° pour les épreuves d'angle) on marque 100,
  // puis le score décroît linéairement jusqu'à 0 à la tolérance de l'épreuve.
  // ±0,02 sur r : même exigence relative que 3 px sur les épreuves de géométrie.
  const GRACE = { px: 3, '°': 1, r: 0.02 };
  const graceOf = (game) => GRACE[game.unit];
  const scoreOf = (game, err) => {
    const g = graceOf(game);
    if (err <= g) return 100;
    return Math.round(100 * Math.max(0, 1 - (err - g) / (game.tol - g)));
  };
  const avg = (a) => (a.length ? Math.round(a.reduce((s, v) => s + v, 0) / a.length) : 0);
  const current = () => G.byId[state.queue[state.gi]];

  /* ---------- écrans ---------- */
  function show(name) {
    for (const [k, el] of Object.entries(screens)) el.hidden = k !== name;
    $('#quit').hidden = name !== 'play';
    window.scrollTo(0, 0);
    if (name === 'home') renderHome();
    if (name !== 'play') { stopTask(); state.phase = 'idle'; sync(); }
  }

  // « note » : présentation des réglages de la rubrique dans « Régler le parcours ».
  const FAMILIES = [
    { id: 'eye', title: 'Coup d’œil', cls: 'tiles' },
    { id: 'mind', title: 'Mémoire', cls: 'tiles',
      note: 'Chaque jeu se joue en un nombre fixe d’essais, sans vies. Un essai réussi ajoute un élément au suivant, un essai raté rejoue la même longueur. L’incrémentation fixe le nombre d’éléments à retenir&nbsp;: le minimum au premier essai, le maximum comme plafond, qui rapporte 100 points.' },
    { id: 'keys', title: 'Clavier', cls: 'tiles' },
    { id: 'geo', title: 'Géographie', cls: 'tiles' },
  ];

  function renderHome() {
    const wrap = $('#tiles');
    wrap.innerHTML = FAMILIES.map((f) => `
      <section class="tile-group" aria-labelledby="fam-${f.id}">
        <h3 id="fam-${f.id}">${f.title}</h3>
        <ul class="${f.cls}">
          ${G.games.filter((g) => g.family === f.id).map((g) => {
            const b = best[g.id];
            return `
            <li>
              <button class="tile" type="button" data-game="${g.id}">
                <span class="tile-icon">${g.icon}</span>
                <span class="tile-name">${g.name}</span>
                <span class="tile-blurb">${g.blurb}</span>
                <span class="tile-best">${b != null ? `Record&nbsp;: <b>${b}</b>/100` : 'Pas encore joué'}</span>
              </button>
            </li>`;
          }).join('')}
        </ul>
      </section>`).join('');
    renderSetup();
  }

  // Durée estimée : temps moyen des jeux cochés, multiplié par le nombre d'épreuves.
  function duration(n) {
    const per = settings.ids.reduce((s, id) => s + secondsOf(G.byId[id]), 0) / settings.ids.length;
    const min = Math.round((n * per) / 60);
    return min < 1 ? 'moins d’une minute' : `environ ${min} minute${min > 1 ? 's' : ''}`;
  }

  function renderSetup() {
    const n = settings.count;
    const k = settings.ids.length;
    const rec = best.runs[runKey()];
    $('#count').textContent = n;
    $('[data-step="-1"]').disabled = n <= COUNT_MIN;
    $('[data-step="1"]').disabled = n >= COUNT_MAX;
    $('#home-record').innerHTML = `${n} mini-jeu${n > 1 ? 'x' : ''}, ${duration(n)}.`
      + (rec != null ? ` Record avec ces réglages&nbsp;: <strong>${rec}/100</strong>` : '');
    $('#setup-summary').textContent = k === ALL_IDS.length
      ? `${n} épreuve${n > 1 ? 's' : ''}, tous les jeux`
      : `${n} épreuve${n > 1 ? 's' : ''}, ${k} jeu${k > 1 ? 'x' : ''} sur ${ALL_IDS.length}`;

    const chips = $('#chips');
    if (!chips.children.length) {
      chips.innerHTML = G.games.map((g) => `
        <label class="chip">
          <input type="checkbox" value="${g.id}">
          <span class="chip-icon">${g.icon}</span>
          <span>${g.name}</span>
        </label>`).join('');
    }
    for (const box of chips.querySelectorAll('input')) {
      box.checked = settings.ids.includes(box.value);
      // On garde toujours au moins un jeu coché.
      box.disabled = box.checked && k === 1;
    }

    let note = 'L’ordre est tiré au hasard à chaque partie.';
    if (n > k) note = `Avec ${n} épreuves pour ${k} jeu${k > 1 ? 'x' : ''} coché${k > 1 ? 's' : ''}, certains reviendront plusieurs fois. ${note}`;
    else if (n < k) note = `${n} jeu${n > 1 ? 'x' : ''} tiré${n > 1 ? 's' : ''} au hasard parmi les ${k} cochés à chaque partie.`;
    $('#setup-note').textContent = note;
    renderOpts();
  }

  /* Réglages des épreuves, rangés par rubrique : valent pour le parcours comme pour l'entraînement. */
  const MINUS = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10h10"/></svg>';
  const PLUS = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10h10M10 5v10"/></svg>';
  function optControl(gr, o) {
    const id = `${gr.id}:${o.key}`;
    const lab = `opt-${gr.id}-${o.key}`;
    if (o.type === 'toggle') {
      return `
        <label class="setup-row opt-toggle">
          <span class="setup-label">${o.label}</span>
          <input type="checkbox" class="switch" data-opt-toggle="${id}">
        </label>`;
    }
    if (o.type === 'multi') {
      return `
        <fieldset class="setup-pick">
          <legend class="setup-label">${o.label}</legend>
          <div class="chips">
            ${o.choices.map((c) => `
              <label class="chip chip-text"><input type="checkbox" data-opt-multi="${id}" value="${c.value}"><span>${c.label}</span></label>`).join('')}
          </div>
        </fieldset>`;
    }
    return `
      <div class="setup-row">
        <span class="setup-label" id="${lab}">${o.label}</span>
        <div class="stepper stepper-opt" role="group" aria-labelledby="${lab}">
          <button type="button" data-opt="${id}" data-dir="-1" aria-label="${o.label}, ${gr.title} : diminuer">${MINUS}</button>
          <output data-opt-out="${id}" aria-live="polite"></output>
          <button type="button" data-opt="${id}" data-dir="1" aria-label="${o.label}, ${gr.title} : augmenter">${PLUS}</button>
        </div>
      </div>`;
  }
  function renderOpts() {
    const box = $('#game-opts');
    if (!box.children.length) {
      box.innerHTML = FAMILIES.filter((f) => GROUPS.some((gr) => gr.family === f.id)).map((f) => `
        <section class="opt-family" aria-labelledby="optfam-${f.id}">
          <h3 class="opt-family-title" id="optfam-${f.id}">${f.title}</h3>
          ${f.note ? `<p class="setup-note">${f.note}</p>` : ''}
          ${GROUPS.filter((gr) => gr.family === f.id).map((gr) => `
            <div class="opt-group" role="group" aria-labelledby="opt-${gr.id}">
              <h4 class="opt-title" id="opt-${gr.id}"><span class="chip-icon">${gr.icon}</span>${gr.title}</h4>
              ${gr.options.map((o) => optControl(gr, o)).join('')}
              ${gr.note ? `<p class="setup-note">${gr.note}</p>` : ''}
              <button type="button" class="link" data-opt-reset="${gr.id}">Valeurs par défaut</button>
            </div>`).join('')}
        </section>`).join('');
    }
    for (const gr of GROUPS) {
      const cur = settings.opts[gr.id];
      for (const o of gr.options) {
        const id = `${gr.id}:${o.key}`;
        const v = cur[o.key];
        if (o.type === 'toggle') {
          box.querySelector(`[data-opt-toggle="${id}"]`).checked = v;
        } else if (o.type === 'multi') {
          for (const c of box.querySelectorAll(`[data-opt-multi="${id}"]`)) {
            c.checked = v.includes(c.value);
            // On garde toujours au moins un choix coché.
            c.disabled = c.checked && v.length === 1;
          }
        } else {
          box.querySelector(`[data-opt-out="${id}"]`).textContent = o.fmt(v);
          box.querySelector(`[data-opt="${id}"][data-dir="-1"]`).disabled = v <= o.min;
          box.querySelector(`[data-opt="${id}"][data-dir="1"]`).disabled = v >= o.max;
        }
      }
      // Désactivé plutôt que masqué : le bouton qui vient de servir garde le focus clavier.
      box.querySelector(`[data-opt-reset="${gr.id}"]`).disabled = gr.options.every((o) => isDefault(o, cur[o.key]));
    }
  }

  const optTarget = (attr) => {
    const [gid, key] = attr.split(':');
    return { gr: groupById[gid], cur: settings.opts[gid], key };
  };
  $('#game-opts').addEventListener('click', (e) => {
    const step = e.target.closest('[data-opt]');
    const reset = e.target.closest('[data-opt-reset]');
    if (step) {
      const { gr, cur, key } = optTarget(step.dataset.opt);
      const o = optOf(gr, key);
      cur[key] = snap(o, cur[key] + Number(step.dataset.dir) * o.step);
      // Le départ pousse le plafond, et le plafond le départ : jamais de départ au-dessus du plafond.
      if (key === 'start' && cur.start > cur.limit) cur.limit = cur.start;
      if (key === 'limit' && cur.limit < cur.start) cur.start = cur.limit;
    } else if (reset) {
      const gr = groupById[reset.dataset.optReset];
      settings.opts[gr.id] = cleanOpts(gr, null);
    } else return;
    saveSettings();
    renderSetup();
  });
  $('#game-opts').addEventListener('change', (e) => {
    const box = e.target;
    if (!(box instanceof HTMLInputElement)) return;
    if (box.dataset.optToggle) {
      const { cur, key } = optTarget(box.dataset.optToggle);
      cur[key] = box.checked;
    } else if (box.dataset.optMulti) {
      const { gr, cur, key } = optTarget(box.dataset.optMulti);
      const set = new Set(cur[key]);
      if (box.checked) set.add(box.value); else set.delete(box.value);
      if (!set.size) { box.checked = true; return; }
      cur[key] = optOf(gr, key).choices.map((c) => c.value).filter((v) => set.has(v));
    } else return;
    saveSettings();
    renderSetup();
  });

  $('#chips').addEventListener('change', (e) => {
    const box = e.target;
    if (!(box instanceof HTMLInputElement)) return;
    const set = new Set(settings.ids);
    if (box.checked) set.add(box.value); else set.delete(box.value);
    if (!set.size) { box.checked = true; return; }
    settings.ids = ALL_IDS.filter((id) => set.has(id));
    saveSettings();
    renderSetup();
  });
  $('#setup').addEventListener('click', (e) => {
    const step = e.target.closest('[data-step]');
    const pick = e.target.closest('[data-pick]');
    if (step) settings.count = clamp(settings.count + Number(step.dataset.step), COUNT_MIN, COUNT_MAX);
    else if (pick && pick.dataset.pick === 'all') settings.ids = ALL_IDS.slice();
    else if (pick && pick.dataset.pick === 'match') settings.count = settings.ids.length;
    else return;
    saveSettings();
    renderSetup();
  });

  /* ---------- déroulé ---------- */
  function start(mode, id) {
    state.mode = mode;
    state.queue = mode === 'run' ? buildQueue() : [id];
    state.gi = 0;
    state.log = [];
    show('play');
    startRound(0);
    if (!isTask(current())) canvas.focus({ preventScroll: true });
  }

  /* ---------- épreuves de réflexes et de mémoire ---------- */
  const stage = $('#stage');
  let task = null;

  function stopTask() {
    if (task) task.stop();
    task = null;
    stage.hidden = true;
    stage.innerHTML = '';
    stage.parentElement.classList.remove('is-task');
    state.taskHint = null;
  }

  function startTask(game) {
    state.scene = null;
    state.noise = null;
    state.phase = 'task';
    stage.hidden = false;
    stage.parentElement.classList.add('is-task');
    const round = state.round;
    const gi = state.gi;
    // Les rappels d'une épreuve déjà quittée ne doivent plus rien toucher.
    const alive = () => task === ctrl && state.round === round && state.gi === gi;
    const api = {
      finish({ score, text }) {
        if (!alive() || state.phase !== 'task') return;
        state.log.push({ id: game.id, score });
        state.phase = 'reveal';
        state.revealAt = performance.now();
        showNext();
        setInstr(`${text} Soit ${score} points. ${verdict(score)}`);
        updateHud();
        sync();
      },
      instr(html) { if (alive() && state.phase === 'task') setInstr(html); },
      hint(h) { if (alive()) { state.taskHint = h; sync(); } },
      assist: () => state.assist,
    };
    let ctrl = null;
    task = ctrl = { stop() {} };
    const real = game.start(stage, api, optsFor(game));
    ctrl.stop = () => real.stop();
  }

  function showNext() {
    const lastRound = state.round === rounds() - 1;
    const lastGame = state.gi === state.queue.length - 1;
    const next = $('#next');
    next.textContent = !lastRound ? 'Manche suivante' : lastGame ? 'Voir le résultat' : 'Épreuve suivante';
    next.hidden = false;
  }

  function startRound(r) {
    const game = current();
    stopTask();
    state.round = r;
    state.last = null;
    canvas.classList.remove('reveal');
    $('#next').hidden = true;
    if (isTask(game)) {
      state.scene = null;
      updateHud();
      setInstr(game.instruction);
      render();
      startTask(game);
      sync();
      return;
    }
    state.scene = game.make();
    state.phase = 'aim';
    state.last = null;
    state.noise = makeNoise(game);
    state.shown = state.pointer ? computeShown(state.pointer) : null;
    canvas.classList.remove('reveal');
    $('#next').hidden = true;
    updateHud();
    setInstr(game.instruction);
    render();
    sync();
  }

  function commit() {
    const game = current();
    const s = state.scene;
    if (state.phase !== 'aim' || !state.shown) return;
    const p = state.shown;
    if (game.tooClose && game.tooClose(s, p)) {
      setInstr('<span class="warn">Trop près du sommet.</span> Cliquez plus loin pour indiquer une direction.');
      return;
    }
    const err = game.error(s, p);
    const score = scoreOf(game, err);
    state.last = { p, err, score, truth: game.truthPoint(s, p) };
    state.log.push({ id: game.id, score });
    state.phase = 'reveal';
    state.revealAt = performance.now();
    canvas.classList.add('reveal');
    showNext();

    setInstr(`Écart de <span class="hit">${fmt(err, game.unit)}</span>, soit ${score} points. ${verdict(score)}`);
    updateHud();
    animateLoupe();
    sync();
  }

  function verdict(score) {
    if (score === 100) return 'Dans le mille.';
    if (score >= 95) return 'Impeccable.';
    if (score >= 85) return 'Très juste.';
    if (score >= 70) return 'Bien vu.';
    if (score >= 45) return 'Presque.';
    return 'Raté de peu… ou de beaucoup.';
  }

  function advance() {
    if (state.phase !== 'reveal') return;
    if (state.round < rounds() - 1) return startRound(state.round + 1);
    if (state.gi < state.queue.length - 1) { state.gi += 1; return startRound(0); }
    finish();
  }

  function finish() {
    // Une ligne par jeu, dans l'ordre de première apparition, avec tous ses scores.
    const byId = new Map();
    for (const { id, score } of state.log) {
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id).push(score);
    }
    const rows = [...byId].map(([id, list]) => ({ g: G.byId[id], list, mean: avg(list) }));
    for (const r of rows) best[r.g.id] = Math.max(best[r.g.id] ?? 0, r.mean);
    const total = avg(state.log.map((e) => e.score));
    let isRecord = false;
    let prev = null;
    if (state.mode === 'run') {
      const key = runKey();
      prev = best.runs[key];
      isRecord = prev == null || total > prev;
      best.runs[key] = Math.max(prev ?? 0, total);
    }
    store.write(best);

    $('#r-score').textContent = total;
    $('#r-title').textContent = rank(total);
    $('#r-sub').textContent = state.mode === 'run'
      ? (isRecord ? 'Nouveau record personnel avec ces réglages.' : `Votre record avec ces réglages reste à ${prev}/100.`)
      : `Épreuve « ${rows[0].g.name} », ${state.log.length} manche${state.log.length > 1 ? 's' : ''}.`;
    const oneEach = rows.every((r) => r.list.length === 1);
    $('.result-table').classList.toggle('single-round', oneEach);
    $('.result-table th:nth-child(3)').textContent = oneEach ? 'Score' : 'Moyenne';
    $('#r-rows').innerHTML = rows.map((r) => `
      <tr>
        <td>${r.g.name}</td>
        <td class="rounds">${r.list.map((v) => `<span>${v}</span>`).join('')}</td>
        <td><div class="bar"><span><i style="width:${r.mean}%"></i></span><b>${r.mean}</b></div></td>
      </tr>`).join('');
    $('#again').textContent = state.mode === 'run' ? 'Rejouer le parcours' : 'Rejouer cette épreuve';
    show('results');
  }

  function rank(t) {
    if (t >= 93) return 'Œil de lynx';
    if (t >= 85) return 'Œil d’horloger';
    if (t >= 72) return 'Œil de dessinateur';
    if (t >= 55) return 'Œil honnête';
    return 'Œil à affûter';
  }

  /* ---------- HUD ---------- */
  function updateHud() {
    const game = current();
    $('#g-step').textContent = state.mode === 'run'
      ? `Épreuve ${state.gi + 1} sur ${state.queue.length}`
      : 'Entraînement';
    $('#g-name').textContent = game.name;
    // En parcours, les repères suivent les épreuves et le score est la moyenne en cours.
    const list = state.log.map((e) => e.score);
    const total = state.mode === 'run' ? state.queue.length : rounds();
    const pos = state.mode === 'run' ? state.gi : state.round;
    const word = state.mode === 'run' ? 'Épreuve' : 'Manche';
    $('#g-score').textContent = list.length ? avg(list) : '–';
    $('#g-pips').setAttribute('aria-label', state.mode === 'run' ? 'Épreuves' : 'Manches');
    $('#g-pips').classList.toggle('many', total > 4 && total <= 12);
    $('#g-pips').classList.toggle('lots', total > 12);
    $('#g-pips').innerHTML = Array.from({ length: total }, (_, i) => {
      const cls = i < list.length ? 'done' : i === pos ? 'now' : '';
      const label = i < list.length ? `${word} ${i + 1} : ${list[i]} points` : `${word} ${i + 1}`;
      return `<li class="${cls}" aria-label="${label}"></li>`;
    }).join('');
  }
  function setInstr(html) { $('#g-instr').innerHTML = html; }

  /* ---------- rendu ---------- */
  let scale = 1;
  function resize() {
    const r = canvas.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    scale = canvas.width / G.W;
    render();
  }
  new ResizeObserver(resize).observe(canvas);

  let rafPending = false;
  function requestRender() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => { rafPending = false; render(); });
  }

  function render() {
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    G.background(ctx);
    const game = current();
    // Les épreuves de réflexes et de mémoire n'ont pas de figure : la planche reste vierge.
    if (!game || isTask(game) || !state.scene) return;
    game.draw(ctx, state.scene);
    if (state.phase === 'aim' && state.shown) crosshair(state.shown);
    if (state.phase === 'reveal' && state.last) reveal(game);
  }

  function crosshair(p) {
    const c = G.C.user;
    ctx.save();
    ctx.strokeStyle = c;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.moveTo(p.x + dx * 5, p.y + dy * 5);
      ctx.lineTo(p.x + dx * 17, p.y + dy * 17);
    }
    ctx.stroke();
    ctx.restore();
    G.dot(ctx, p, 1.8, c);

    // Valeur visée, pour les épreuves qui se jouent sur une échelle.
    const game = current();
    if (game.aimLabel) {
      ctx.save();
      ctx.font = '700 16px "Atkinson Hyperlegible", system-ui, sans-serif';
      ctx.fillStyle = c;
      ctx.textAlign = 'center';
      ctx.fillText(game.aimLabel(state.scene, p), clamp(p.x, 40, G.W - 40), p.y - 26);
      ctx.restore();
    }
  }

  function reveal(game) {
    const { p, truth, err } = state.last;
    game.guides(ctx, state.scene, p);
    G.segment(ctx, p, truth, { color: 'rgba(234,241,247,.6)', width: 1 });
    G.ring(ctx, truth, 9, G.C.truth, 2);
    G.dot(ctx, truth, 3.2, G.C.truth);
    G.dot(ctx, p, 5, G.C.user);

    if (!game.noLoupe) loupe(p, truth);

    // étiquette d'écart, posée après la loupe pour ne pas y être grossie
    ctx.save();
    ctx.font = '700 16px "Atkinson Hyperlegible", system-ui, sans-serif';
    const label = game.unit === 'r' ? `écart ${fmt(err, game.unit)}` : fmt(err, game.unit);
    const tw = ctx.measureText(label).width;
    const lx = clamp(p.x + 14, 8, G.W - tw - 16);
    const ly = clamp(p.y - 14, 24, G.H - 8);
    ctx.fillStyle = 'rgba(10,32,56,.85)';
    ctx.fillRect(lx - 6, ly - 17, tw + 12, 24);
    ctx.fillStyle = G.C.user;
    ctx.fillText(label, lx, ly);
    ctx.restore();
  }

  /* La loupe : copie de la planche, grossie autour de l'écart. */
  function loupe(p, truth) {
    const t = state.loupeT;
    if (t <= 0) return;
    const R = 92;
    const mid = lerp(p, truth, 0.5);
    const d = dist(p, truth);
    // Au-delà, les deux points ne tiennent plus dans la loupe même à faible grossissement.
    if (d > 90) return;
    const Z = clamp((R * 0.72) / (d / 2 + 6), 2, 8);
    const sr = R / Z;

    let lx = mid.x < G.W / 2 ? mid.x + 190 : mid.x - 190;
    let ly = mid.y < G.H / 2 ? mid.y + 140 : mid.y - 140;
    lx = clamp(lx, R + 12, G.W - R - 12);
    ly = clamp(ly, R + 12, G.H - R - 30);

    off.width = canvas.width;
    off.height = canvas.height;
    offCtx.drawImage(canvas, 0, 0);

    const r = R * t;
    ctx.save();
    G.ring(ctx, mid, sr, 'rgba(234,241,247,.7)', 1.2);
    const ang = Math.atan2(ly - mid.y, lx - mid.x);
    G.segment(ctx, { x: mid.x + Math.cos(ang) * sr, y: mid.y + Math.sin(ang) * sr },
      { x: lx - Math.cos(ang) * r, y: ly - Math.sin(ang) * r }, { color: 'rgba(234,241,247,.5)', width: 1 });

    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, TAU);
    ctx.fillStyle = G.C.plate;
    ctx.fill();
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(off,
      (mid.x - sr) * scale, (mid.y - sr) * scale, sr * 2 * scale, sr * 2 * scale,
      lx - r, ly - r, r * 2, r * 2);
    ctx.restore();

    G.ring(ctx, { x: lx, y: ly }, r, G.C.line, 2);
    if (t >= 1) {
      ctx.save();
      ctx.font = '700 14px "Atkinson Hyperlegible", system-ui, sans-serif';
      ctx.fillStyle = G.C.line;
      ctx.textAlign = 'center';
      ctx.fillText(`×${Math.round(Z)}`, lx, ly + R + 20);
      ctx.restore();
    }
  }

  function animateLoupe() {
    if (reduceMotion.matches) { state.loupeT = 1; render(); return; }
    const t0 = performance.now();
    const step = (now) => {
      if (state.phase !== 'reveal') return;
      const k = Math.min(1, (now - t0) / 280);
      state.loupeT = 1 - Math.pow(1 - k, 3);
      render();
      if (k < 1) requestAnimationFrame(step);
    };
    state.loupeT = 0;
    requestAnimationFrame(step);
  }

  /* ---------- visée ---------- */
  function toLogical(e) {
    const r = canvas.getBoundingClientRect();
    return pt(((e.clientX - r.left) / r.width) * G.W, ((e.clientY - r.top) / r.height) * G.H);
  }

  function computeShown(p) {
    const game = current();
    const s = state.scene;
    let q = game.project ? game.project(s, p) : p;
    if (state.assist !== 'off' && state.noise) {
      let ideal = game.ideal(s, q, noiseFor(game, state.noise));
      if (game.project) ideal = game.project(s, ideal);
      const d = dist(q, ideal);
      const R = tune.range;
      const inner = R * 0.35;
      let w = d <= inner ? 1 : d >= R ? 0 : 1 - (d - inner) / (R - inner);
      w = w * w * (3 - 2 * w);
      q = lerp(q, ideal, w);
    }
    return q;
  }

  canvas.addEventListener('pointermove', (e) => {
    canvas.classList.remove('kbd');
    if (state.phase !== 'aim') return;
    state.pointer = toLogical(e);
    state.shown = computeShown(state.pointer);
    requestRender();
  });
  canvas.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && state.phase === 'aim') { state.shown = null; requestRender(); }
  });
  canvas.addEventListener('pointerdown', (e) => {
    if (state.phase !== 'aim' || !e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    state.pointer = toLogical(e);
    state.shown = computeShown(state.pointer);
    requestRender();
  });
  canvas.addEventListener('pointerup', (e) => {
    if (state.phase !== 'aim' || !e.isPrimary) return;
    state.pointer = toLogical(e);
    state.shown = computeShown(state.pointer);
    commit();
  });

  // Navigation au Tab : la planche doit montrer son focus en arrivant dessus.
  document.addEventListener('keydown', (e) => { if (e.key === 'Tab') canvas.classList.add('kbd'); });

  canvas.addEventListener('keydown', (e) => {
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (arrows[e.key] || e.key === 'Enter' || e.key === ' ') canvas.classList.add('kbd');
    if (arrows[e.key] && state.phase === 'aim') {
      e.preventDefault();
      const k = e.shiftKey ? 10 : 1;
      const base = state.pointer || pt(G.W / 2, G.H / 2);
      state.pointer = pt(clamp(base.x + arrows[e.key][0] * k, 0, G.W), clamp(base.y + arrows[e.key][1] * k, 0, G.H));
      state.shown = computeShown(state.pointer);
      render();
    } else if ((e.key === 'Enter' || e.key === ' ') && state.phase === 'aim') {
      e.preventDefault();
      if (!state.shown) { state.pointer = pt(G.W / 2, G.H / 2); state.shown = computeShown(state.pointer); render(); return; }
      commit();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (screens.play.hidden || state.phase !== 'reveal') return;
    // Juste après la fin d'une épreuve de frappe, l'Espace du dernier mot ne doit pas sauter le bilan.
    if (performance.now() - state.revealAt < 700) return;
    if ((e.key === 'Enter' || e.key === ' ') && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      advance();
    }
  });

  /* ---------- boutons ---------- */
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action], [data-game]');
    if (!el) return;
    if (el.dataset.game) start('single', el.dataset.game);
    else if (el.dataset.action === 'run') start('run');
    else if (el.dataset.action === 'home') show('home');
  });
  // Les épreuves autonomes placent elles-mêmes le focus (champ de saisie, grille) : la planche ne le leur vole pas.
  $('#next').addEventListener('click', () => { advance(); if (!isTask(current())) canvas.focus({ preventScroll: true }); });
  $('#again').addEventListener('click', () => start(state.mode, state.queue[0]));

  /* ======================================================================
     Coulisses (stream) — rien de visible à l'écran du jeu.
     Tapez « oeil » au clavier : active / coupe l'aimant de visée.
     Tapez « regie » : ouvre la fenêtre de régie (à garder hors capture).
     ====================================================================== */
  /* Réglages de l'aimant, pilotés depuis la régie et conservés d'une session à l'autre.
     force : 0 à 100, le niveau de score visé (0 ≈ 60 points, 100 ≈ 95 à 100).
     range : portée en unités de planche ; le viseur ne glisse qu'à cette distance de sa cible. */
  const TUNE_KEY = 'jao.tune';
  const tune = (() => {
    let t = {};
    try { t = JSON.parse(localStorage.getItem(TUNE_KEY) || '{}'); } catch { /* réglage illisible */ }
    return {
      force: Number.isFinite(t.force) ? clamp(t.force, 0, 100) : 70,
      range: Number.isFinite(t.range) ? clamp(t.range, 20, 150) : 70,
    };
  })();
  const saveTune = () => { try { localStorage.setItem(TUNE_KEY, JSON.stringify(tune)); } catch { /* stockage indisponible */ } };

  // Écart visé, en fraction de la plage notée au-delà de la zone parfaite.
  const JITTER = 0.05;
  const targetFrac = () => 0.4 * (1 - tune.force / 100);

  // Le tirage aléatoire est fait une fois par manche ; la force ne fait que le mettre
  // à l'échelle. Bouger le curseur déplace donc le viseur en douceur, sans sauts.
  function makeNoise() {
    return { j: rand(-1, 1), th: rand(0, TAU), s: Math.random() < 0.5 ? -1 : 1 };
  }
  function noiseFor(game, seed) {
    const g = graceOf(game);
    const span = game.tol - g;
    const frac = targetFrac() + seed.j * JITTER;
    // Sous la zone parfaite, l'écart reste réel mais rapporte 100 : à pleine force, environ un coup sur deux.
    const m = frac >= 0 ? g + frac * span : g * (1 + frac / JITTER) * 0.9 + g * 0.1;
    return {
      dx: Math.cos(seed.th) * m,
      dy: Math.sin(seed.th) * m,
      da: toRad(m) * seed.s,
      du: m * seed.s,
    };
  }

  function setAssist(mode) {
    if (!['off', 'on'].includes(mode)) return;
    state.assist = mode;
    document.body.classList.toggle('hc', mode !== 'off');
    refreshAim();
    sync();
  }

  function setTune(t) {
    if (Number.isFinite(t.force)) tune.force = clamp(t.force, 0, 100);
    if (Number.isFinite(t.range)) tune.range = clamp(t.range, 20, 150);
    saveTune();
    refreshAim();
    sync();
  }

  function refreshAim() {
    if (state.phase !== 'aim' || !current() || isTask(current())) return;
    if (!state.noise) state.noise = makeNoise();
    if (state.pointer) state.shown = computeShown(state.pointer);
    render();
  }

  let regie = null;
  function openRegie() {
    const w = window.open('regie.html', 'jao-regie', 'popup=yes,width=440,height=620');
    if (w) regie = w;
  }

  function sync() {
    if (!regie || regie.closed) return;
    const game = state.phase === 'idle' ? null : current();
    try {
      regie.postMessage({
        app: 'jao',
        type: 'state',
        assist: state.assist,
        force: tune.force,
        range: tune.range,
        phase: state.phase,
        gameId: game ? game.id : null,
        gameName: game ? game.name : null,
        round: state.round + 1,
        rounds: rounds(),
        scene: game ? state.scene : null,
        task: isTask(game) ? state.taskHint : null,
        last: state.last,
      }, '*');
    } catch { /* fenêtre fermée entre-temps */ }
  }

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || d.app !== 'jao') return;
    if (d.type === 'hello') { regie = e.source; sync(); }
    else if (d.type === 'assist') setAssist(d.mode);
    else if (d.type === 'tune') setTune(d);
  });

  let typed = '';
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
    // Ce qu'on tape dans un champ (dactylo, nom de pays…) n'est pas un code : « oeil » est un mot de la dactylo.
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) { typed = ''; return; }
    typed = (typed + e.key.toLowerCase()).slice(-10);
    if (typed.endsWith('oeil')) { typed = ''; setAssist(state.assist === 'off' ? 'on' : 'off'); }
    else if (typed.endsWith('regie')) { typed = ''; openRegie(); }
  });

  renderHome();
})();
