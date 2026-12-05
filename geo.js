/* L'œil juste — épreuves de géographie, reprises de GeoGayssr.
   Même contrat que les épreuves de mémoire (voir tasks.js) : start(root, api, opts) → { stop() }.
   Les deux épreuves partagent leurs réglages (groupe « geo ») : opts = { zones, count }.
   La carte (197 pays de l'ONU, voir outils/geo-donnees.mjs) n'est chargée qu'à la première épreuve. */
(function (root) {
  'use strict';

  const G = root.JAO;
  const NS = 'http://www.w3.org/2000/svg';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  const CONTINENTS = [
    { value: 'Europe', label: 'Europe' },
    { value: 'Africa', label: 'Afrique' },
    { value: 'Asia', label: 'Asie' },
    { value: 'North America', label: 'Amérique du Nord' },
    { value: 'South America', label: 'Amérique du Sud' },
    { value: 'Oceania', label: 'Océanie' },
  ];

  /* ---------- tolérance orthographique (reprise de GeoGayssr, js/saisie.js) ----------
     Accents, traits d'union, apostrophes et article initial ignorés ; une faute pardonnée
     par tranche de cinq caractères, aucune en dessous de cinq ; une inversion de deux
     lettres voisines acceptée. Un nom partagé par deux pays n'est jamais deviné. */
  const EQUIV = { 'æ': 'ae', 'œ': 'oe', 'ø': 'o', 'å': 'a', 'ß': 'ss', 'đ': 'd', 'ð': 'd', 'þ': 'th', 'ł': 'l', 'ı': 'i' };
  const APOSTROPHES = /[‘’‛ʼʹ´`]/g;
  const ARTICLE = /^(?:l['\s]\s*|le\s+|la\s+|les\s+|the\s+)/;
  const PER_FAULT = 5;
  const FLOOR = 5;

  function normalize(text) {
    if (typeof text !== 'string') return '';
    let s = text.toLowerCase();
    s = s.replace(/[æœøåßđðþłı]/g, (c) => EQUIV[c]);
    s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
    s = s.replace(APOSTROPHES, "'");
    s = s.replace(/[^a-z0-9']+/g, ' ').replace(/\s+/g, ' ').trim();
    s = s.replace(ARTICLE, '');
    return s.replace(/'/g, ' ').replace(/\s+/g, ' ').trim();
  }

  // Distance de Levenshtein, abandonnée dès qu'elle dépasse le seuil.
  function editDistance(a, b, max) {
    if (a === b) return 0;
    if (!a.length) return b.length;
    if (!b.length) return a.length;
    if (Math.abs(a.length - b.length) > max) return max + 1;
    const short = a.length <= b.length ? a : b;
    const long = a.length <= b.length ? b : a;
    const n = short.length;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    let cur = new Array(n + 1);
    for (let i = 1; i <= long.length; i++) {
      cur[0] = i;
      let rowMin = i;
      const code = long.charCodeAt(i - 1);
      for (let j = 1; j <= n; j++) {
        let v = prev[j - 1] + (short.charCodeAt(j - 1) === code ? 0 : 1);
        if (prev[j] + 1 < v) v = prev[j] + 1;
        if (cur[j - 1] + 1 < v) v = cur[j - 1] + 1;
        cur[j] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > max) return max + 1;
      [prev, cur] = [cur, prev];
    }
    return prev[n];
  }

  function makeResolver(entities, alias) {
    const index = new Map();
    const forms = [];
    const add = (text, id) => {
      const form = normalize(text);
      if (!form) return;
      const known = index.get(form);
      if (known) { if (known.id !== id) known.shared = true; return; }
      const entry = { form, id, shared: false };
      index.set(form, entry);
      forms.push(entry);
    };
    for (const e of entities) { add(e.fr, e.id); add(e.en, e.id); }
    for (const e of entities) for (const a of alias[e.id] || []) add(a, e.id);

    return function resolve(input) {
      const s = normalize(input);
      if (!s) return null;
      const exact = index.get(s);
      if (exact) return exact.shared ? null : exact.id;

      const max = s.length < FLOOR ? 0 : Math.floor(s.length / PER_FAULT);
      let bestId = null, bestDist = Infinity, ambiguous = false, sharedDist = Infinity;
      if (max > 0) {
        for (const entry of forms) {
          if (Math.abs(s.length - entry.form.length) > max) continue;
          const d = editDistance(s, entry.form, max);
          if (d > max) continue;
          if (entry.shared) { sharedDist = Math.min(sharedDist, d); continue; }
          if (d < bestDist) { bestId = entry.id; bestDist = d; ambiguous = false; }
          else if (d === bestDist && entry.id !== bestId) ambiguous = true;
        }
      }
      if (ambiguous) return null;
      if (bestId !== null) return sharedDist <= bestDist ? null : bestId;
      if (sharedDist !== Infinity || s.length < FLOOR) return null;
      // Deux lettres voisines inversées : « Frnace » vaut France.
      let swapped = null;
      for (let i = 0; i + 1 < s.length; i++) {
        if (s[i] === s[i + 1]) continue;
        const hit = index.get(s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2));
        if (!hit || hit.shared) continue;
        if (swapped !== null && swapped !== hit.id) return null;
        swapped = hit.id;
      }
      return swapped;
    };
  }

  /* ---------- données, chargées une seule fois ---------- */
  let loading = null;
  let resolver = null;
  function loadData() {
    if (root.JAO_GEO) return Promise.resolve(root.JAO_GEO);
    if (!loading) {
      loading = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'geo-data.js';
        s.onload = () => (root.JAO_GEO ? resolve(root.JAO_GEO) : reject(new Error('données absentes')));
        s.onerror = () => { loading = null; s.remove(); reject(new Error('chargement impossible')); };
        document.head.appendChild(s);
      });
    }
    return loading;
  }

  /* ---------- déroulé commun aux deux épreuves ---------- */
  function quiz(rootEl, api, opts, mode) {
    let dead = false;
    let timers = [];
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));

    rootEl.innerHTML = '<div class="task-center"><p class="task-kicker">Chargement de la carte…</p></div>';
    api.hint({});   // la régie n'affiche que « en cours »

    loadData().then((data) => {
      if (dead) return;
      if (!resolver) resolver = makeResolver(data.entites, data.alias);
      run(data);
    }, () => {
      if (dead) return;
      rootEl.innerHTML = '<div class="task-center"><p class="task-kicker">La carte n’a pas pu être chargée.</p><p class="task-hint">Vérifiez la connexion, puis relancez l’épreuve.</p></div>';
      api.instr('Carte indisponible.');
    });

    function run(data) {
      const zones = new Set(opts.zones);
      const pool = data.entites.filter((e) => zones.has(e.c) && (mode === 'map' || e.forme));
      const list = shuffle(pool.slice()).slice(0, opts.count);
      const byId = new Map(data.entites.map((e) => [e.id, e]));
      let i = 0, good = 0, busy = false;
      const missed = [];

      rootEl.innerHTML = `
        <div class="geo">
          <p class="task-kicker geo-stats"></p>
          <svg class="geo-svg${mode === 'shape' ? ' is-shape' : ''}" preserveAspectRatio="xMidYMid meet" role="img"></svg>
          <form class="geo-form" novalidate>
            <label class="sr-only" for="geo-in">Nom du pays</label>
            <input id="geo-in" class="geo-input" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" placeholder="Nom du pays">
            <button class="btn btn-primary" type="submit">Valider</button>
            <button class="btn btn-quiet" type="button" data-skip>Je ne sais pas</button>
          </form>
          <p class="geo-feedback" aria-live="polite"></p>
        </div>`;
      const svg = rootEl.querySelector('.geo-svg');
      const form = rootEl.querySelector('.geo-form');
      const input = form.querySelector('input');
      const stats = rootEl.querySelector('.geo-stats');
      const feedback = rootEl.querySelector('.geo-feedback');

      // Carte : tous les pays sont dessinés une fois ; chaque question ne change que le cadrage et la surbrillance.
      const paths = new Map();
      let marker = null;
      if (mode === 'map') {
        const sea = document.createElementNS(NS, 'rect');
        sea.setAttribute('class', 'geo-sea');
        sea.setAttribute('x', -data.w); sea.setAttribute('y', -data.h);
        sea.setAttribute('width', data.w * 3); sea.setAttribute('height', data.h * 3);
        svg.appendChild(sea);
        for (const e of data.entites) {
          const p = document.createElementNS(NS, 'path');
          p.setAttribute('d', e.d);
          p.setAttribute('class', 'geo-land');
          svg.appendChild(p);
          paths.set(e.id, p);
        }
        // Repère des pays trop petits pour être vus : un anneau autour de leur zone.
        marker = document.createElementNS(NS, 'circle');
        marker.setAttribute('class', 'geo-ring');
        svg.appendChild(marker);
      } else {
        const p = document.createElementNS(NS, 'path');
        p.setAttribute('class', 'geo-shape');
        svg.appendChild(p);
        paths.set('shape', p);
      }

      const setState = (state) => {
        const p = mode === 'map' ? paths.get(list[i].id) : paths.get('shape');
        p.classList.remove('is-target', 'is-good', 'is-bad');
        p.classList.add(state);
        if (marker) marker.setAttribute('class', `geo-ring ${state}`);
      };

      function ask() {
        const e = list[i];
        busy = false;
        stats.textContent = `Pays ${i + 1} sur ${list.length} · ${good} trouvé${good > 1 ? 's' : ''}`;
        feedback.textContent = '';
        feedback.className = 'geo-feedback';
        input.value = '';
        input.disabled = false;
        form.querySelectorAll('button').forEach((b) => { b.disabled = false; });

        if (mode === 'map') {
          if (i > 0) paths.get(list[i - 1].id).classList.remove('is-target', 'is-good', 'is-bad');
          const p = paths.get(e.id);
          p.classList.add('is-target');
          svg.appendChild(p);   // au premier plan : son contour n'est pas recouvert par les voisins
          svg.appendChild(marker);
          // Cadrage modéré : le voisinage reste visible, c'est lui qui permet de reconnaître le pays.
          const [x0, y0, x1, y1] = e.forme || e.zone;
          const ratio = 3 / 2;
          const w = Math.max((x1 - x0) * 2.6, (y1 - y0) * 2.6 * ratio, data.w / 6);
          const h = w / ratio;
          const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
          svg.setAttribute('viewBox', `${cx - w / 2} ${cy - h / 2} ${w} ${h}`);
          const small = Math.max(x1 - x0, y1 - y0) < w * 0.03;
          marker.style.display = small || e.pastille ? '' : 'none';
          marker.setAttribute('cx', cx); marker.setAttribute('cy', cy);
          marker.setAttribute('r', w * 0.025);
          marker.setAttribute('class', 'geo-ring is-target');
          svg.setAttribute('aria-label', 'Carte : le pays à nommer est surligné en jaune.');
          api.instr('Quel est ce pays&nbsp;? Écrivez son nom.');
        } else {
          // Silhouette seule, cadrée sur son contour : le Vatican et la Russie prennent la même place.
          const [x0, y0, x1, y1] = e.forme;
          const w = Math.max(x1 - x0, 1), h = Math.max(y1 - y0, 1);
          const m = Math.max(w, h) * 0.08;
          svg.setAttribute('viewBox', `${x0 - m} ${y0 - m} ${w + 2 * m} ${h + 2 * m}`);
          const p = paths.get('shape');
          p.setAttribute('d', e.d);
          p.setAttribute('class', 'geo-shape');
          svg.setAttribute('aria-label', 'Silhouette d’un pays à reconnaître.');
          api.instr('À quel pays appartient cette silhouette&nbsp;?');
        }
        input.focus({ preventScroll: true });
      }

      function answer(text, skipped) {
        if (busy) return;
        const e = list[i];
        let id = null;
        if (!skipped) {
          if (!text.trim()) return;
          id = resolver(text);
          if (id === null) {
            feedback.innerHTML = `«&nbsp;${esc(text.trim())}&nbsp;» n’est pas reconnu. Réessayez.`;
            feedback.className = 'geo-feedback is-warn';
            input.select();
            return;
          }
        }
        busy = true;
        input.disabled = true;
        form.querySelectorAll('button').forEach((b) => { b.disabled = true; });
        if (id === e.id) {
          good += 1;
          setState('is-good');
          feedback.innerHTML = `Juste&nbsp;: <b>${esc(e.fr)}</b>.`;
          feedback.className = 'geo-feedback is-good';
          later(next, 900);
        } else {
          missed.push(e.fr);
          setState('is-bad');
          const said = id ? ` Vous avez répondu ${esc(byId.get(id).fr)}.` : '';
          feedback.innerHTML = `C’était <b>${esc(e.fr)}</b>.${said}`;
          feedback.className = 'geo-feedback is-bad';
          later(next, 2200);
        }
      }

      function next() {
        i += 1;
        if (i < list.length) return ask();
        end();
      }

      function end() {
        const n = list.length;
        const score = n ? Math.round((good / n) * 100) : 0;
        rootEl.innerHTML = `
          <div class="task-center">
            <p class="task-kicker">${good} pays sur ${n}</p>
            ${missed.length
              ? `<p class="task-hint">À revoir&nbsp;: ${missed.map(esc).join(', ')}.</p>`
              : '<p class="task-hint">Aucune erreur.</p>'}
          </div>`;
        api.finish({
          score,
          text: `<span class="hit">${good} pays sur ${n}</span> reconnus.`,
        });
      }

      form.addEventListener('submit', (ev) => { ev.preventDefault(); answer(input.value, false); });
      form.querySelector('[data-skip]').addEventListener('click', () => answer('', true));
      ask();
    }

    return { stop() { dead = true; timers.forEach(clearTimeout); timers = []; } };
  }

  const ICON = (body) =>
    `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  const GLOBE = ICON('<circle cx="16" cy="16" r="12"/><path d="M4 16h24"/><path d="M16 4c3.5 3.4 5 7.4 5 12s-1.5 8.6-5 12c-3.5-3.4-5-7.4-5-12s1.5-8.6 5-12Z"/>');

  // Réglages partagés par les deux épreuves, affichés une seule fois dans le panneau.
  G.optionGroups = G.optionGroups || [];
  G.optionGroups.push({
    id: 'geo',
    title: 'Les deux épreuves',
    icon: GLOBE,
    family: 'geo',
    options: [
      { key: 'zones', type: 'multi', label: 'Zones', choices: CONTINENTS, def: CONTINENTS.map((c) => c.value) },
      { key: 'count', label: 'Pays par épreuve', min: 3, max: 30, step: 1, def: 10, fmt: (v) => `${v} pays` },
    ],
    note: 'Carte des 197 pays de l’ONU. Une seule chance par pays ; le score est la part de bonnes réponses. Si une zone compte moins de pays que demandé, l’épreuve s’arrête à son dernier pays.',
  });

  const geoNom = {
    id: 'geo-nom',
    kind: 'task',
    family: 'geo',
    optionsGroup: 'geo',
    practiceRounds: 1,
    seconds: (o) => o.count * 8,
    name: 'Le nom du pays',
    blurb: 'Un pays s’allume sur la carte du monde. Écrivez son nom.',
    instruction: 'Écrivez le nom du pays surligné.',
    icon: GLOBE,
    start: (rootEl, api, opts) => quiz(rootEl, api, opts, 'map'),
  };

  const geoForme = {
    id: 'geo-forme',
    kind: 'task',
    family: 'geo',
    optionsGroup: 'geo',
    practiceRounds: 1,
    seconds: (o) => o.count * 8,
    name: 'La silhouette',
    blurb: 'Reconnaissez un pays à sa seule silhouette, sans carte ni voisins.',
    instruction: 'Écrivez le nom du pays dont c’est la silhouette.',
    icon: ICON('<path d="M7 9l5-3 4 2 5-1 4 4-1 5 2 4-4 4-5-1-4 3-4-2-3-5 1-4Z"/>'),
    start: (rootEl, api, opts) => quiz(rootEl, api, opts, 'shape'),
  };

  for (const t of [geoNom, geoForme]) {
    G.games.push(t);
    G.byId[t.id] = t;
  }
})(window);
