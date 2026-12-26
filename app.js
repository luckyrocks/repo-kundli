/* Repo Kundli page: form, GitHub fetch, chart, share card. Plain script, no build step. */
(() => {
  const $ = id => document.getElementById(id);
  const SVG = 'http://www.w3.org/2000/svg';
  const UI = {
    en: {
      lede: 'Enter a GitHub repo and read its stars. The astrology is a joke. The numbers are real.',
      label: 'GitHub repo', go: 'Read kundli', reading: 'Reading the stars…',
      try: 'Or pick one', fine: 'Uses GitHub’s public API straight from your browser. Nothing is stored on a server. Public repos only.',
      outof: 'of 36 gun', doshas: 'Doshas found', yogas: 'Shubh yog', share: 'Share card',
      download: 'Download card', copy: 'Copy text', copied: 'Copied', downloaded: 'Card saved',
      nodosha: 'No doshas found. The pandit is a little suspicious.', upay: 'Remedy:', gun: 'gun',
      rashi: 'Rashi', empty: 'owner/repo', emptyDesc: 'The chart fills in once you enter a repo.',
      bad_input: 'Type it as owner/repo, for example facebook/react.',
      not_found: 'GitHub has no public repo by that name. Check the spelling.',
      rate_limit: 'GitHub allows about ten kundlis an hour without sign-in. Try again in {m} minutes.',
      offline: 'Could not reach GitHub from here. Check your connection, or pick a saved example.',
      github_error: 'GitHub returned an error. Try again in a minute.',
      snap: 'Saved snapshot from {d}. The live site fetches fresh numbers.',
      shareText: '{repo} scored {score}/36 on Repo Kundli. Top dosha: {dosha}',
      shareClean: '{repo} scored {score}/36 on Repo Kundli with no doshas.',
    },
    hi: {
      lede: 'GitHub repo ka naam daaliye, grah-dasha hum batayenge. Jyotish mazaak hai. Numbers asli hain.',
      label: 'GitHub repo', go: 'Kundli banaiye', reading: 'Grah-nakshatra dekhe ja rahe hain…',
      try: 'Ya inmein se chuniye', fine: 'GitHub ka public API seedha aapke browser se chalta hai. Kisi server pe kuch save nahi hota. Sirf public repos.',
      outof: '36 mein se', doshas: 'Kundli ke dosh', yogas: 'Shubh yog', share: 'Share card',
      download: 'Card download kijiye', copy: 'Text copy kijiye', copied: 'Copy ho gaya', downloaded: 'Card save ho gaya',
      nodosha: 'Koi dosh nahi mila. Pandit ji ko thoda shak hai.', upay: 'Upay:', gun: 'gun',
      rashi: 'Rashi', empty: 'owner/repo', emptyDesc: 'Repo ka naam daalte hi kundli bhar jayegi.',
      bad_input: 'Naam owner/repo ki tarah likhiye, jaise facebook/react.',
      not_found: 'Is naam ka koi public repo GitHub pe nahi mila. Spelling dekh lijiye.',
      rate_limit: 'Bina sign-in ke GitHub ghante mein lagbhag das kundli banane deta hai. {m} minute baad koshish kijiye.',
      offline: 'Yahan se GitHub tak pahunch nahi paye. Internet dekhiye, ya koi saved example chuniye.',
      github_error: 'GitHub se error aaya. Ek minute baad dobara koshish kijiye.',
      snap: '{d} ka saved snapshot. Live site pe taaza numbers aate hain.',
      shareText: '{repo} ko Repo Kundli mein {score}/36 gun mile. Sabse bada dosh: {dosha}',
      shareClean: '{repo} ko Repo Kundli mein {score}/36 gun mile, aur ek bhi dosh nahi.',
    },
  };
  /* Where each of the 12 houses sits in the 400x400 chart: [x, y, size class] in engine order. */
  const SLOT = [[200, 104, 'd'], [38, 100, 's'], [100, 40, 't'], [300, 40, 't'], [38, 300, 's'], [100, 362, 't'],
    [300, 362, 't'], [200, 300, 'd'], [100, 202, 'd'], [300, 202, 'd'], [362, 100, 's'], [362, 300, 's']];
  const SIZE = { d: [19, 12.5], t: [16, 11.5], s: [15, 11] };

  let lang = 'en', facts = null, kundli = null, samples = {}, cardBlob = null, fromSnapshot = false;
  try { lang = localStorage.getItem('rk-lang') || (/Kolkata|Calcutta/.test(Intl.DateTimeFormat().resolvedOptions().timeZone) ? 'hi' : 'en'); } catch (e) {}
  const t = (k, v = {}) => (UI[lang][k] || '').replace(/\{(\w+)\}/g, (_, x) => v[x] ?? '');

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const say = (text, err) => { $('msg').textContent = text || ''; $('msg').className = 'msg' + (err ? ' err' : ''); };

  async function gh(path) {
    const res = await fetch('https://api.github.com' + path, { headers: { Accept: 'application/vnd.github+json' } });
    let data = null; try { data = await res.json(); } catch (e) {}
    return { status: res.status, data, link: res.headers.get('link') || '', remaining: +(res.headers.get('x-ratelimit-remaining') ?? 1), reset: +(res.headers.get('x-ratelimit-reset') || 0) };
  }
  const cacheGet = k => { try { const c = JSON.parse(localStorage.getItem('rk:' + k)); return c && Date.now() - c.t < 6 * 3600e3 ? c.f : null; } catch (e) { return null; } };
  const cacheSet = (k, f) => { try { localStorage.setItem('rk:' + k, JSON.stringify({ t: Date.now(), f })); } catch (e) {} };

  async function read(input) {
    const p = Kundli.parseRepo(input);
    if (!p) return say(t('bad_input'), true);
    const key = `${p.owner}/${p.repo}`.toLowerCase();
    $('go').disabled = true; say(t('reading'));
    try {
      fromSnapshot = false;
      facts = cacheGet(key);
      if (!facts) { facts = await Kundli.collect(p.owner, p.repo, gh); cacheSet(key, facts); }
      say('');
    } catch (e) {
      if (!e.code && samples[key]) { facts = samples[key]; fromSnapshot = true; say(''); }
      else {
        facts = null;
        const m = e.reset ? Math.max(1, Math.ceil((e.reset * 1000 - Date.now()) / 60000)) : 30;
        say(t(e.code || 'offline', { m }), true);
      }
    }
    $('go').disabled = false;
    if (facts) {
      render();
      try { const u = new URL(location.href); u.searchParams.set('repo', facts.full_name); history.replaceState(null, '', u); } catch (e) {}
      if (matchMedia('(max-width:860px)').matches) document.querySelector('.sheet').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function drawChart(houses) {
    const svg = $('chart');
    svg.querySelectorAll('.ln,g').forEach(n => n.remove());
    const mk = (tag, attrs) => { const n = document.createElementNS(SVG, tag); for (const a in attrs) n.setAttribute(a, attrs[a]); return n; };
    svg.append(mk('rect', { class: 'ln', x: 2, y: 2, width: 396, height: 396 }),
      mk('path', { class: 'ln', d: 'M2 2 398 398M398 2 2 398M200 2 398 200 200 398 2 200Z' }));
    houses.forEach((h, i) => {
      const [x, y, k] = SLOT[i], [fv, fl] = SIZE[k];
      const g = mk('g', h.bad ? { class: 'bad' } : {});
      const v = mk('text', { class: 'v', x, y: y - 2, 'font-size': fv }); v.textContent = h.value;
      const l = mk('text', { class: 'l', x, y: y + fl + 3, 'font-size': fl }); l.textContent = h.label;
      const max = k === 'd' ? 150 : k === 't' ? 118 : 70;
      if (String(h.value).length * fv * 0.56 > max) { v.setAttribute('textLength', max); v.setAttribute('lengthAdjust', 'spacingAndGlyphs'); }
      g.append(v, l); svg.append(g);
    });
  }

  function render() {
    document.documentElement.lang = lang === 'hi' ? 'hi-Latn' : 'en';
    document.querySelectorAll('[data-t]').forEach(n => { n.textContent = t(n.dataset.t); });
    document.querySelectorAll('.lang button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
    if (!facts) {
      $('name').textContent = t('empty'); $('desc').textContent = t('emptyDesc');
      drawChart(Kundli.analyze({ created_at: new Date().toISOString(), pushed_at: new Date().toISOString(), root: {}, commits: {} }, lang).houses.map(h => ({ label: h.label, value: '?' })));
      $('result').hidden = true; $('snap').hidden = true;
      return;
    }
    kundli = Kundli.analyze(facts, lang);
    $('name').textContent = kundli.full_name; $('desc').textContent = kundli.description;
    drawChart(kundli.houses);
    $('snap').hidden = !fromSnapshot;
    $('snap').textContent = t('snap', { d: new Date(facts.fetched_at).toLocaleDateString(lang === 'hi' ? 'en-IN' : 'en', { day: 'numeric', month: 'short', year: 'numeric' }) });
    $('score').textContent = kundli.score;
    $('verdict').textContent = kundli.verdict; $('verdict-line').textContent = kundli.verdict_line;
    $('rashi').textContent = `${t('rashi')}: ${kundli.rashi.name}. ${kundli.rashi.line}`;
    $('note').hidden = !kundli.note; $('note').textContent = kundli.note || '';
    const d = $('doshas'); d.replaceChildren();
    if (!kundli.doshas.length) d.append(el('p', '', t('nodosha')));
    kundli.doshas.forEach(x => {
      const it = el('div', 'item'), h = el('h4', '', x.name);
      h.append(el('small', '', `−${x.cost} ${t('gun')}`));
      const u = el('p', 'upay'); u.append(el('b', '', t('upay') + ' '), x.upay);
      it.append(h, el('p', '', x.line), u); d.append(it);
    });
    const y = $('yogas'); y.replaceChildren();
    $('yog-block').hidden = !kundli.yogas.length;
    kundli.yogas.forEach(x => { const it = el('div', 'item yog'); it.append(el('h4', '', x.name), el('p', '', x.line)); y.append(it); });
    $('result').hidden = false;
    drawCard();
  }

  /* ---- share card: 1080x1350 PNG drawn on a canvas ---- */
  function wrap(ctx, text, x, y, maxW, lh, maxLines) {
    const words = String(text).split(/\s+/); let line = '', n = 0;
    for (let i = 0; i < words.length; i++) {
      const next = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(next).width > maxW && line) {
        n++;
        if (n === maxLines) { ctx.fillText(line.replace(/[\s.,]+$/, '') + '…', x, y); return y + lh; }
        ctx.fillText(line, x, y); y += lh; line = words[i];
      } else line = next;
    }
    if (line) { ctx.fillText(line, x, y); y += lh; }
    return y;
  }
  async function drawCard() {
    const k = kundli; if (!k) return;
    try { await Promise.all([document.fonts.load('48px "Rozha One"'), document.fonts.load('700 30px Mukta'), document.fonts.load('400 30px Mukta')]); } catch (e) {}
    if (k !== kundli) return;
    const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d'), RED = '#a5121b', INK = '#21150b', BLUE = '#2b2f77', SOFT = '#6a5226';
    x.fillStyle = '#f8e7a4'; x.fillRect(0, 0, W, H);
    x.strokeStyle = RED; x.lineWidth = 5; x.strokeRect(28, 28, W - 56, H - 56); x.lineWidth = 2.5; x.strokeRect(44, 44, W - 88, H - 88);
    x.textAlign = 'center'; x.fillStyle = RED; x.font = '40px "Rozha One"'; x.fillText('॥ शुभ लाभ ॥', W / 2, 118);
    x.fillStyle = INK; x.font = '64px "Rozha One"';
    let name = k.full_name; while (x.measureText(name).width > W - 180 && name.length > 8) name = name.slice(0, -2);
    x.fillText(name === k.full_name ? name : name + '…', W / 2, 198);
    // chart
    const S = 580, ox = (W - S) / 2, oy = 236, sc = S / 400;
    x.strokeStyle = RED; x.lineWidth = 4; x.strokeRect(ox, oy, S, S);
    x.beginPath(); x.moveTo(ox, oy); x.lineTo(ox + S, oy + S); x.moveTo(ox + S, oy); x.lineTo(ox, oy + S);
    x.moveTo(ox + S / 2, oy); x.lineTo(ox + S, oy + S / 2); x.lineTo(ox + S / 2, oy + S); x.lineTo(ox, oy + S / 2); x.closePath(); x.stroke();
    k.houses.forEach((h, i) => {
      const [hx, hy, kind] = SLOT[i], [fv, fl] = SIZE[kind], max = (kind === 'd' ? 150 : kind === 't' ? 118 : 70) * sc;
      x.fillStyle = h.bad ? RED : INK; x.font = `700 ${fv * sc}px Mukta`;
      x.fillText(h.value, ox + hx * sc, oy + (hy - 2) * sc, max);
      x.fillStyle = SOFT; x.font = `400 ${fl * sc}px Mukta`; x.fillText(h.label, ox + hx * sc, oy + (hy + fl + 3) * sc, max);
    });
    // stamp
    const sx = 190, sy = 975;
    x.save(); x.translate(sx, sy); x.rotate(-0.16); x.strokeStyle = BLUE; x.fillStyle = BLUE;
    x.lineWidth = 6; x.beginPath(); x.arc(0, 0, 112, 0, 7); x.stroke(); x.lineWidth = 2.5; x.beginPath(); x.arc(0, 0, 98, 0, 7); x.stroke();
    x.font = '92px "Rozha One"'; x.fillText(String(k.score), 0, 22); x.font = '24px "Rozha One"'; x.fillText(t('outof'), 0, 58);
    x.restore();
    // verdict + top doshas
    x.textAlign = 'left'; x.fillStyle = RED; x.font = '54px "Rozha One"'; x.fillText(k.verdict, 340, 895);
    x.fillStyle = INK; x.font = '400 30px Mukta'; let yy = wrap(x, k.verdict_line, 340, 938, 650, 40, 2) + 12;
    const top = k.doshas.slice(0, 2);
    if (!top.length) { x.font = '400 30px Mukta'; wrap(x, t('nodosha'), 340, yy + 10, 650, 40, 2); }
    top.forEach(d => {
      x.fillStyle = RED; x.font = '34px "Rozha One"'; x.fillText(d.name, 340, yy + 12);
      x.fillStyle = INK; x.font = '400 28px Mukta'; yy = wrap(x, d.line, 340, yy + 50, 650, 37, 2) + 16;
    });
    x.textAlign = 'center'; x.fillStyle = SOFT; x.font = '400 26px Mukta';
    const host = /^(localhost|127\.|$)|claude|artifact/.test(location.hostname) ? 'Repo Kundli' : location.host;
    x.fillText(host, W / 2, H - 66);
    c.toBlob(b => {
      if (k !== kundli || !b) return;
      cardBlob = b; const img = $('card'); if (img.src) URL.revokeObjectURL(img.src);
      img.src = URL.createObjectURL(b); img.alt = `${k.full_name}: ${k.score}/36, ${k.verdict}`;
    }, 'image/png');
  }
  const shareText = () => t(kundli.doshas.length ? 'shareText' : 'shareClean', { repo: kundli.full_name, score: kundli.score, dosha: kundli.doshas[0] ? `${kundli.doshas[0].name}. ${kundli.doshas[0].line}` : '' });
  const flash = (btn, key) => { const old = btn.dataset.t; btn.textContent = t(key); setTimeout(() => { btn.textContent = t(old); }, 1600); };

  $('dl').addEventListener('click', async e => {
    if (!cardBlob) return;
    const name = `repo-kundli-${kundli.full_name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.png`;
    const file = new File([cardBlob], name, { type: 'image/png' });
    try {
      if (matchMedia('(pointer:coarse)').matches && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: shareText() }); return; }
    } catch (err) { if (err && err.name === 'AbortError') return; }
    const a = el('a'); a.href = URL.createObjectURL(cardBlob); a.download = name; document.body.append(a); a.click(); a.remove();
    flash(e.currentTarget, 'downloaded');
  });
  $('copy').addEventListener('click', async e => {
    const btn = e.currentTarget;
    try { await navigator.clipboard.writeText(shareText() + (location.protocol.startsWith('http') && !/claude/.test(location.hostname) ? ' ' + location.href : '')); flash(btn, 'copied'); } catch (err) {}
  });
  $('f').addEventListener('submit', e => { e.preventDefault(); read($('repo').value); });
  document.querySelectorAll('.lang button').forEach(b => b.addEventListener('click', () => {
    lang = b.dataset.lang; try { localStorage.setItem('rk-lang', lang); } catch (e) {}
    say(''); render();
  }));

  render();
  fetch('samples.json').then(r => (r.ok ? r.json() : {})).then(s => {
    samples = s || {};
    const names = Object.values(samples).map(f => f.full_name);
    if (!names.length) return;
    names.forEach(n => { const b = el('button', '', n); b.type = 'button'; b.addEventListener('click', () => { $('repo').value = n; read(n); }); $('chips').append(b); });
    $('try').hidden = false;
  }).catch(() => {});
  try { const q = new URLSearchParams(location.search).get('repo'); if (q) { $('repo').value = q; read(q); } } catch (e) {}
})();
