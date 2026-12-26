/* Repo Kundli engine: collects public GitHub facts and turns them into a kundli.
   No AI, no server. Runs in the browser and in Node (for tests). */
const Kundli = (() => {
  const DAY = 86400000;

  function parseRepo(input) {
    if (!input) return null;
    let s = String(input).trim().replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/^github\.com\//i, '');
    s = s.replace(/\.git$/i, '').replace(/[#?].*$/, '').replace(/^\/+|\/+$/g, '');
    const m = s.match(/^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})(?:\/.*)?$/);
    return m ? { owner: m[1], repo: m[2] } : null;
  }

  const LAZY = /^(fix(es|ed)?|update[sd]?|wip|changes?|misc|stuff|test(ing)?|minor|temp|asdf*|final|done|commit|new|edit(ed)?|bug ?fix(es)?|initial commit|first commit|init|update readme(\.md)?|typo|cleanup|refactor|\.+|-+)$/i;
  const BOT = /\[bot\]$|^dependabot|^renovate|^github-actions|^greenkeeper|-bot$/i;
  const TEST_DIR = /^(tests?|spec|specs|__tests__|e2e|cypress|testing|test-suite)$/i;
  const TEST_FILE = /^(jest|vitest|karma|playwright|cypress)\.config\.|^(pytest\.ini|tox\.ini|phpunit\.xml(\.dist)?|\.rspec|conftest\.py)$|^tests?\.[a-z0-9]+$/i;
  const TEST_PATH = /(^|\/)(tests?|__tests__|spec|specs|e2e)\/|[._-](test|spec)\.[a-z]+$|_test\.(go|py|rs|c|cc|cpp)$|(^|\/)test_[^/]+\.py$|(^|\/)tests?\.[a-z0-9]+$/i;
  const CI_ROOT = /^(\.travis\.yml|\.circleci|\.gitlab-ci\.yml|azure-pipelines\.yml|jenkinsfile|\.drone\.yml|appveyor\.yml|\.appveyor\.yml|bitbucket-pipelines\.yml|\.buildkite|\.cirrus\.yml)$/i;

  /* get(path) must resolve to { status, data, link } */
  async function collect(owner, repo, get) {
    const base = await get(`/repos/${owner}/${repo}`);
    if (base.status === 404) throw Object.assign(new Error('not_found'), { code: 'not_found' });
    if (base.status === 403 || base.status === 429) throw Object.assign(new Error('rate_limit'), { code: 'rate_limit', reset: base.reset });
    if (base.status !== 200) throw Object.assign(new Error('github_error'), { code: 'github_error' });
    const r = base.data, full = r.full_name;

    const [cm, ct, iss, cb] = await Promise.all([
      get(`/repos/${full}/commits?per_page=100`),
      get(`/repos/${full}/contents/`),
      get(`/repos/${full}/issues?state=open&sort=created&direction=asc&per_page=10`),
      get(`/repos/${full}/contributors?per_page=1&anon=true`),
    ]);
    if ([cm, ct, iss, cb].some(x => (x.status === 403 || x.status === 429) && x.remaining === 0))
      throw Object.assign(new Error('rate_limit'), { code: 'rate_limit', reset: cm.reset });

    const commits = summariseCommits(Array.isArray(cm.data) ? cm.data : []);
    const names = Array.isArray(ct.data) ? ct.data.map(e => ({ name: e.name, type: e.type })) : [];
    const has = re => names.some(e => re.test(e.name));
    const root = {
      hasReadme: has(/^readme(\.|$)/i),
      hasLicenseFile: has(/^(licen[sc]e|copying|unlicense)(\.|$)/i),
      hasTests: names.some(e => (e.type === 'dir' && TEST_DIR.test(e.name)) || TEST_FILE.test(e.name)),
      hasCI: has(CI_ROOT),
      hasEnv: names.some(e => e.type === 'file' && /^\.env(\.local|\.production|\.prod)?$/i.test(e.name)),
      hasNodeModules: names.some(e => e.type === 'dir' && e.name === 'node_modules'),
    };

    const hasGithubDir = names.some(e => e.type === 'dir' && e.name === '.github');
    const hasWorkflows = async () => {
      const wf = await get(`/repos/${full}/contents/.github/workflows`);
      return wf.status === 200 && Array.isArray(wf.data) && wf.data.some(f => /\.ya?ml$/i.test(f.name));
    };
    if (!root.hasTests && (r.size || 0) < 2000000) {
      const tr = await get(`/repos/${full}/git/trees/${encodeURIComponent(r.default_branch)}?recursive=1`);
      const ok = tr.status === 200 && tr.data && Array.isArray(tr.data.tree);
      const paths = ok ? tr.data.tree.map(t => t.path) : [];
      if (paths.some(p => TEST_PATH.test(p))) root.hasTests = true;
      else if (!ok || tr.data.truncated) root.testsUnknown = true;
      if (paths.some(p => /^\.github\/workflows\/[^/]+\.ya?ml$/i.test(p))) root.hasCI = true;
      else if (!root.hasCI && hasGithubDir && !ok) root.hasCI = await hasWorkflows();
    } else if (!root.hasTests) {
      root.testsUnknown = true;
      if (!root.hasCI && hasGithubDir) root.hasCI = await hasWorkflows();
    } else if (!root.hasCI && hasGithubDir) {
      root.hasCI = await hasWorkflows();
    }

    let contributors = null;
    if (cb.status === 200) {
      const m = cb.link && cb.link.match(/[?&]page=(\d+)>;\s*rel="last"/);
      contributors = m ? +m[1] : (Array.isArray(cb.data) ? cb.data.length : null);
    }
    const oldest = Array.isArray(iss.data) ? iss.data.find(i => !i.pull_request) : null;

    return {
      full_name: full,
      description: r.description || '',
      stars: r.stargazers_count || 0,
      forks: r.forks_count || 0,
      open_issues: r.open_issues_count || 0,
      created_at: r.created_at,
      pushed_at: r.pushed_at,
      language: r.language || null,
      license: r.license && r.license.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : (r.license ? 'custom' : null),
      archived: !!r.archived,
      is_fork: !!r.fork,
      contributors,
      commits,
      root,
      oldest_open_issue_at: oldest ? oldest.created_at : null,
      fetched_at: new Date().toISOString(),
    };
  }

  function summariseCommits(list) {
    const humans = [];
    let lazy = 0, lazyEg = null, msgs = 0, weekend = 0;
    for (const c of list) {
      const who = (c.author && c.author.login) || (c.commit && c.commit.author && c.commit.author.name) || 'unknown';
      const isBot = (c.author && c.author.type === 'Bot') || BOT.test(who);
      const msg = ((c.commit && c.commit.message) || '').split('\n')[0].trim();
      const date = c.commit && c.commit.author && c.commit.author.date;
      if (isBot) continue;
      humans.push(who);
      if (date) { const d = new Date(date).getUTCDay(); if (d === 0 || d === 6) weekend++; }
      if (!/^Merge /i.test(msg)) {
        msgs++;
        if (msg.length <= 3 || LAZY.test(msg)) { lazy++; if (!lazyEg) lazyEg = msg.slice(0, 24) || '.'; }
      }
    }
    const count = {};
    humans.forEach(h => { count[h] = (count[h] || 0) + 1; });
    const top = Object.entries(count).sort((a, b) => b[1] - a[1])[0] || [null, 0];
    const first = list[0];
    return {
      n: humans.length,
      top_author: top[0],
      top_share: humans.length ? top[1] / humans.length : 0,
      unique_authors: Object.keys(count).length,
      weekend_share: humans.length ? weekend / humans.length : 0,
      lazy_share: msgs ? lazy / msgs : 0,
      lazy_example: lazyEg,
      last_commit_at: first && first.commit && first.commit.author ? first.commit.author.date : null,
    };
  }

  /* ---------- wording ---------- */
  function ago(ms, lang) {
    const d = Math.max(0, Math.floor(ms / DAY));
    const u = lang === 'hi'
      ? { y: ['saal', 'saal'], m: ['mahina', 'mahine'], d: ['din', 'din'], t: 'aaj' }
      : { y: ['year', 'years'], m: ['month', 'months'], d: ['day', 'days'], t: 'today' };
    if (d >= 365) { const y = Math.floor(d / 365); return `${y} ${u.y[y > 1 ? 1 : 0]}`; }
    if (d >= 30) { const m = Math.floor(d / 30); return `${m} ${u.m[m > 1 ? 1 : 0]}`; }
    if (d >= 1) return `${d} ${u.d[d > 1 ? 1 : 0]}`;
    return u.t;
  }
  function num(n) {
    if (n == null) return '?';
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (n >= 1e4) return Math.round(n / 1e3) + 'k';
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
    return String(n);
  }
  const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => (v[k] != null ? v[k] : ''));

  const RASHI = {
    JavaScript: ['Mithun', 'Two faces: == and ===.', 'Do chehre: == aur ===.'],
    TypeScript: ['Kanya', 'Wants a type for everything, including feelings.', 'Har cheez ka type chahiye, jazbaat ka bhi.'],
    Python: ['Tula', 'Lives for balance. One wrong indent and it all tips over.', 'Santulan hi jeevan hai. Ek galat indent aur sab ulta.'],
    Rust: ['Vrishchik', 'Intense and loyal. Nobody escapes the borrow checker.', 'Teevra aur wafadaar. Borrow checker se koi nahi bachta.'],
    Go: ['Mesh', 'Direct to a fault. if err != nil, every time.', 'Seedhi baat, no bakwaas. Har baar if err != nil.'],
    Java: ['Makar', 'Disciplined, corporate, and fond of ceremony.', 'Anushasan, naukri, aur dher saara boilerplate.'],
    C: ['Vrishabh', 'Old, stubborn, and still holding the world up.', 'Purana, ziddi, aur aaj bhi duniya isi pe tiki hai.'],
    'C++': ['Singh', 'Enormous power, zero forgiveness.', 'Shakti apaar, galti ki maafi nahi.'],
    PHP: ['Kark', 'Mocked by everyone, quietly runs the household.', 'Duniya taane deti hai, ghar yahi chalata hai.'],
    Ruby: ['Meen', 'Dreamy and elegant. Misses the old days.', 'Sundar, bhavuk, aur purane dinon ki yaad mein.'],
    Swift: ['Kumbh', 'Modern, polished, lives in a walled garden.', 'Modern, chamakdaar, par apni hi duniya mein.'],
    Kotlin: ['Kumbh', 'Modern and tidy. Politely replacing its elders.', 'Modern aur saaf-suthra. Buzurgon ki jagah le raha hai.'],
    Shell: ['Dhanu', 'An adventurer. One wrong rm and the journey ends.', 'Yatri swabhav. Ek galat rm aur yatra samapt.'],
    HTML: ['Tula', 'Calm and well structured. Not here to argue about being a language.', 'Shaant aur sudaul. Language hai ya nahi, is bahas mein nahi padta.'],
    CSS: ['Mithun', 'Charming until you try to centre something.', 'Bahut pyaara, jab tak kuch centre na karna ho.'],
  };
  const RASHI_DEFAULT = ['Dhanu', 'A free spirit. Follows its own stars.', 'Azaad panchhi. Apne hi sitaron pe chalta hai.'];

  const T = {
    en: {
      doshas: {
        mangal: ['Mangal Dosh', '{top} wrote {pct}% of the last {n} commits. If they take a holiday, so does the repo.', 'Get one more person to merge a pull request this month.'],
        shani: ['Shani ki Sade Saati', 'No commit in {ago}. Saturn moves slowly, but not this slowly.', 'Ship one small commit, or archive it with dignity.'],
        kaalsarp: ['Kaal Sarp Dosh', 'No tests found. Every deploy is an act of faith.', 'Write one test for the function you fear most.'],
        pitra: ['Pitra Dosh', 'No license. The ancestors left a repo but no will.', 'Add a LICENSE file. MIT takes two minutes.'],
        grahan: ['Grahan Dosh', 'No README. The repo is in eclipse and nobody can see what it does.', 'Write five lines: what it is and how to run it.'],
        grahan_half: ['Grahan Dosh', 'No description. A partial eclipse is still an eclipse.', 'Add a one-line description in the repo settings.'],
        guruchandal: ['Guru Chandal Dosh', '{pct}% of recent commit messages read like “{eg}”. Future you will have questions.', 'Say what changed and why, in one line.'],
        rahu: ['Rahu ki Dasha', 'The oldest open issue has been waiting {ago}. It has seen things.', 'Close it, fix it, or label it honestly.'],
        nadi: ['Nadi Dosh', 'No CI found. Code gets merged without anyone checking its pulse.', 'Add one workflow that runs on every push.'],
        ketu: ['Ketu Dosh', '{what} is committed to the repo. Some things were never meant to be public.', 'Remove it, add it to .gitignore, and rotate any secrets.'],
        shukra: ['Shukra Ast', '{pct}% of recent commits landed on a weekend. Venus, planet of leisure, has set.', 'Take one weekend off. The repo will survive.'],
      },
      yogas: {
        raj: ['Raj Yog', '{stars} stars. This repo was born to rule.'],
        gaj: ['Gajakesari Yog', '{n} contributors. The strength of an elephant, in numbers.'],
        budh: ['Budhaditya Yog', 'README, license, tests and CI are all present. A well-raised repo.'],
        lakshmi: ['Lakshmi Yog', '{forks} forks. Prosperity keeps multiplying.'],
        akhand: ['Akhand Jyot', 'Still getting commits this week, {age} after it began. The lamp has never gone out.'],
      },
      verdict: [
        [32, 'Uttam', 'Marry this repo into production.'],
        [24, 'Shubh', 'A few remedies and the stars align.'],
        [16, 'Madhyam', 'Usable, but do the remedies first.'],
        [0, 'Kasht', 'Depend on this repo only after a long puja.'],
      ],
      houses: ['Language', 'Stars', 'Top author', 'README', 'Forks', 'Open issues', 'Contributors', 'Age', 'License', 'Last commit', 'Tests', 'CI'],
      yes: 'Yes', no: 'No', none: 'None', archived: 'This repo is archived. It has attained moksha, so Shani is not counted.',
      ago_suffix: ' ago',
    },
    hi: {
      doshas: {
        mangal: ['Mangal Dosh', 'Pichhle {n} commits mein se {pct}% akele {top} ne kiye. Yeh chhutti pe gaye toh repo bhi chhutti pe.', 'Is mahine kisi doosre se ek pull request merge karwaiye.'],
        shani: ['Shani ki Sade Saati', '{ago} se ek bhi commit nahi. Shani dheere chalte hain, par itna bhi nahi.', 'Ek chhota commit kijiye, ya izzat se archive kar dijiye.'],
        kaalsarp: ['Kaal Sarp Dosh', 'Ek bhi test nahi mila. Har deploy bhagwan bharose.', 'Jis function se sabse zyada darr lagta hai, uska ek test likhiye.'],
        pitra: ['Pitra Dosh', 'License nahi hai. Purvaj repo chhod gaye, vasiyat nahi.', 'LICENSE file jodiye. MIT mein do minute lagte hain.'],
        grahan: ['Grahan Dosh', 'README nahi hai. Repo pe grahan laga hai, kisi ko nahi dikhta yeh karta kya hai.', 'Paanch line likhiye: yeh kya hai aur kaise chalta hai.'],
        grahan_half: ['Grahan Dosh', 'Description khaali hai. Aadha grahan bhi grahan hi hota hai.', 'Repo settings mein ek line ka description daaliye.'],
        guruchandal: ['Guru Chandal Dosh', '{pct}% commit messages “{eg}” jaise hain. Chhe mahine baad aap khud nahi samjhenge.', 'Ek line mein likhiye: kya badla aur kyun.'],
        rahu: ['Rahu ki Dasha', 'Sabse purana issue {ago} se khula hai. Usne bahut kuch dekh liya.', 'Use band kijiye, theek kijiye, ya sach-sach label laga dijiye.'],
        nadi: ['Nadi Dosh', 'CI nahi mila. Code bina nabz dekhe merge ho raha hai.', 'Ek workflow jodiye jo har push pe chale.'],
        ketu: ['Ketu Dosh', '{what} repo mein commit hai. Kuch cheezein duniya ko dikhane ke liye nahi hoti.', 'Ise hataiye, .gitignore mein daaliye, aur secrets badal dijiye.'],
        shukra: ['Shukra Ast', '{pct}% commits Shanivaar-Ravivaar ko hue. Aaram ke grah Shukra ast ho chuke hain.', 'Ek weekend chhutti lijiye. Repo bach jayega.'],
      },
      yogas: {
        raj: ['Raj Yog', '{stars} stars. Yeh repo raaj karne ke liye janma hai.'],
        gaj: ['Gajakesari Yog', '{n} contributors. Haathi jaisi taakat, sangathan mein.'],
        budh: ['Budhaditya Yog', 'README, license, tests, CI sab maujood. Sanskaari repo.'],
        lakshmi: ['Lakshmi Yog', '{forks} forks. Samriddhi badhti hi ja rahi hai.'],
        akhand: ['Akhand Jyot', 'Shuru hue {age} ho gaye, aur is hafte bhi commit hua. Jyot kabhi bujhi nahi.'],
      },
      verdict: [
        [32, 'Uttam', 'Is repo ko production mein byaah dijiye.'],
        [24, 'Shubh', 'Do-chaar upay, aur grah anukool.'],
        [16, 'Madhyam', 'Kaam chalega, par pehle upay kar lijiye.'],
        [0, 'Kasht', 'Is repo pe bharosa lambi pooja ke baad hi kijiye.'],
      ],
      houses: ['Bhasha', 'Stars', 'Mukhya lekhak', 'README', 'Forks', 'Khule issues', 'Contributors', 'Umar', 'License', 'Aakhri commit', 'Tests', 'CI'],
      yes: 'Hai', no: 'Nahi', none: 'Nahi', archived: 'Yeh repo archived hai. Ise moksha mil chuka hai, isliye Shani nahi gine.',
      ago_suffix: ' pehle',
    },
  };

  /* facts -> kundli. Pure and deterministic for a given `now`. */
  function analyze(f, lang = 'en', now = Date.now()) {
    const t = T[lang] || T.en;
    const c = f.commits || {}, root = f.root || {};
    const pct = x => Math.round(x * 100);
    const sinceLast = now - new Date(c.last_commit_at || f.pushed_at).getTime();
    const age = now - new Date(f.created_at).getTime();
    const found = [];
    const add = (key, cost, vars = {}, textKey = key) => {
      const [name, line, upay] = t.doshas[textKey];
      found.push({ key, cost, name, line: fill(line, vars), upay });
    };

    if (c.n >= 10 && c.top_share >= 0.8) add('mangal', 6, { top: c.top_author, pct: pct(c.top_share), n: c.n });
    if (!f.archived && sinceLast >= 365 * DAY) add('shani', 7, { ago: ago(sinceLast, lang) });
    if (!root.hasTests && !root.testsUnknown) add('kaalsarp', 6);
    if (!f.license && !root.hasLicenseFile) add('pitra', 4);
    if (!root.hasReadme) add('grahan', 3);
    else if (!f.description) add('grahan', 1, {}, 'grahan_half');
    if (c.n >= 10 && c.lazy_share >= 0.4) add('guruchandal', 3, { pct: pct(c.lazy_share), eg: c.lazy_example });
    const issueAge = f.oldest_open_issue_at ? now - new Date(f.oldest_open_issue_at).getTime() : 0;
    if (issueAge >= 730 * DAY) add('rahu', 3, { ago: ago(issueAge, lang) });
    if (!root.hasCI) add('nadi', 3);
    if (root.hasEnv || root.hasNodeModules) add('ketu', 5, { what: root.hasEnv ? '.env' : 'node_modules' });
    if (c.n >= 20 && c.weekend_share >= 0.4) add('shukra', 1, { pct: pct(c.weekend_share) });
    found.sort((a, b) => b.cost - a.cost);

    const yogas = [];
    const yo = (key, vars = {}) => { const [name, line] = t.yogas[key]; yogas.push({ key, name, line: fill(line, vars) }); };
    if (f.stars >= 10000) yo('raj', { stars: num(f.stars) });
    if ((f.contributors || 0) >= 100) yo('gaj', { n: num(f.contributors) });
    if (root.hasReadme && (f.license || root.hasLicenseFile) && root.hasTests && root.hasCI) yo('budh');
    if (f.forks >= 1000) yo('lakshmi', { forks: num(f.forks) });
    if (!f.archived && sinceLast <= 7 * DAY && age >= 365 * DAY) yo('akhand', { age: ago(age, lang) });

    const score = Math.max(2, 36 - found.reduce((s, d) => s + d.cost, 0));
    const v = t.verdict.find(x => score >= x[0]);
    const rs = RASHI[f.language] || RASHI_DEFAULT;
    const yn = b => (b ? t.yes : t.no);
    const values = [
      f.language || '?', num(f.stars), c.n ? `${pct(c.top_share)}%` : '?', yn(root.hasReadme), num(f.forks), num(f.open_issues),
      num(f.contributors), ago(age, lang), f.license || (root.hasLicenseFile ? t.yes : t.none),
      ago(sinceLast, lang) + (sinceLast >= DAY ? t.ago_suffix : ''), root.testsUnknown ? '?' : yn(root.hasTests), yn(root.hasCI),
    ];
    const bad = [false, false, found.some(d => d.key === 'mangal'), !root.hasReadme, false, found.some(d => d.key === 'rahu'),
      false, false, found.some(d => d.key === 'pitra'), found.some(d => d.key === 'shani'), !root.hasTests && !root.testsUnknown, !root.hasCI];
    return {
      full_name: f.full_name, description: f.description, score, verdict: v[1], verdict_line: v[2],
      rashi: { name: rs[0], line: lang === 'hi' ? rs[2] : rs[1] },
      houses: t.houses.map((label, i) => ({ label, value: values[i], bad: bad[i] })),
      doshas: found, yogas, note: f.archived ? t.archived : null,
    };
  }

  return { parseRepo, collect, analyze, summariseCommits, num, ago };
})();
if (typeof module !== 'undefined') module.exports = Kundli;
