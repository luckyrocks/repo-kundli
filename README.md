# Repo Kundli

Enter a GitHub repo and get its kundli. The astrology is a joke. The numbers are real.

**Try it: https://luckyrocks.github.io/repo-kundli/**

![Repo Kundli reading kelseyhightower/nocode](demo-page.png)

Repo Kundli reads public data about any GitHub repository and presents it as a
North Indian style horoscope chart. Each "dosha" is a real code health problem,
and each one comes with a remedy you can act on. It works in English and Hinglish.

## What it checks

| Dosha | What it means in real life |
| --- | --- |
| Mangal Dosh | One person wrote 80% or more of the last 100 commits |
| Shani ki Sade Saati | No commit for a year or more |
| Kaal Sarp Dosh | No tests found |
| Pitra Dosh | No license |
| Grahan Dosh | No README, or no description |
| Guru Chandal Dosh | 40% or more of recent commit messages are things like "fix" or "update" |
| Rahu ki Dasha | The oldest open issue is more than two years old |
| Nadi Dosh | No CI found |
| Ketu Dosh | `.env` or `node_modules` is committed |
| Shukra Ast | 40% or more of recent commits landed on a weekend |

Good signs count too: Raj Yog (10k+ stars), Gajakesari Yog (100+ contributors),
Budhaditya Yog (README, license, tests and CI all present), Lakshmi Yog (1k+ forks)
and Akhand Jyot (still getting commits a year or more after it began).

The score starts at 36 gun, the same scale used for matching kundlis, and each
dosha takes some away.

## Share a kundli

Every reading makes a share card you can download:

<img src="demo-card.png" alt="Share card for kelseyhightower/nocode" width="360">

You can also link straight to a reading:
`https://luckyrocks.github.io/repo-kundli/?repo=owner/repo`

## How it works

- Plain HTML, CSS and JavaScript. No build step, no server, no AI, no tracking.
- Your browser calls GitHub's public API directly. Nothing is stored anywhere
  except a short cache in your own browser.
- GitHub allows about 60 API calls an hour without sign-in, which is roughly
  8 to 10 kundlis. The limit is per visitor.
- Only public repos work.
- Weekend commits are counted in UTC, so that one is approximate.

`engine.js` holds all the rules and the wording. `app.js` draws the page and the
share card. `samples.json` is a saved snapshot of a few well-known repos, used
only if GitHub cannot be reached.

## Run it yourself

```
git clone https://github.com/luckyrocks/repo-kundli.git
cd repo-kundli
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Add a dosha

Rules live in the `analyze` function in `engine.js`, and the text for each one is
in the `T` table just above it, once in English and once in Hinglish. Pull
requests with new doshas are welcome, as long as each one maps to something real
and comes with a useful remedy.

## License

MIT
