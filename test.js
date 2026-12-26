/* Run with: node test.js */
const assert = require('assert');
const K = require('./engine.js');
const samples = require('./samples.json');
const NOW = Date.parse('2026-12-26T00:00:00Z');

assert.deepStrictEqual(K.parseRepo('https://github.com/vuejs/core/tree/main'), { owner: 'vuejs', repo: 'core' });
assert.deepStrictEqual(K.parseRepo('github.com/a/b.git'), { owner: 'a', repo: 'b' });
assert.strictEqual(K.parseRepo('not a repo'), null);

for (const lang of ['en', 'hi']) {
  for (const key of Object.keys(samples)) {
    const k = K.analyze(samples[key], lang, NOW);
    assert.ok(k.score >= 2 && k.score <= 36, `${key} score in range`);
    assert.strictEqual(k.houses.length, 12, `${key} has 12 houses`);
    for (const d of k.doshas) assert.ok(d.name && d.line && d.upay && !/[{}]/.test(d.line), `${key} ${d.key} text is filled in`);
    assert.strictEqual(k.score, Math.max(2, 36 - k.doshas.reduce((s, d) => s + d.cost, 0)), `${key} score adds up`);
  }
}

const nocode = K.analyze(samples['kelseyhightower/nocode'], 'en', NOW);
assert.deepStrictEqual(nocode.doshas.map(d => d.key), ['shani', 'kaalsarp', 'rahu', 'nadi']);
assert.ok(nocode.yogas.some(y => y.key === 'raj'));

const messy = K.analyze({
  full_name: 'x/y', description: '', stars: 3, forks: 0, open_issues: 1, language: 'JavaScript', license: null,
  created_at: '2023-01-01T00:00:00Z', pushed_at: '2025-01-01T00:00:00Z', contributors: 1,
  commits: { n: 40, top_author: 'x', top_share: 1, weekend_share: 0.5, lazy_share: 0.6, lazy_example: 'fix', last_commit_at: '2025-01-01T00:00:00Z' },
  root: { hasReadme: true, hasEnv: true }, oldest_open_issue_at: '2023-02-01T00:00:00Z',
}, 'en', NOW);
assert.strictEqual(messy.score, 2);
assert.strictEqual(messy.doshas.length, 10);

const big = K.analyze({ ...samples['vuejs/core'], root: { ...samples['vuejs/core'].root, hasTests: false, testsUnknown: true } }, 'en', NOW);
assert.ok(!big.doshas.some(d => d.key === 'kaalsarp'), 'unknown tests are not counted as missing');

const commits = K.summariseCommits([
  { author: { login: 'a' }, commit: { author: { date: '2026-12-26T10:00:00Z' }, message: 'fix' } },
  { author: { login: 'dependabot[bot]', type: 'Bot' }, commit: { author: { date: '2026-12-25T10:00:00Z' }, message: 'Bump x' } },
  { author: { login: 'b' }, commit: { author: { date: '2026-12-24T10:00:00Z' }, message: 'Explain why the cache is cleared on logout' } },
]);
assert.strictEqual(commits.n, 2);
assert.strictEqual(commits.lazy_share, 0.5);
assert.strictEqual(commits.weekend_share, 0.5);

console.log('All kundli tests passed.');
