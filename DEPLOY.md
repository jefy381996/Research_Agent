# Putting this on Railway

The whole product is one service. There is no separate database to set up: the
library ships with the repository as a single file, and the service rebuilds
its search index on the first boot — about four seconds, once.

## Part 1 — get it running (five minutes, nothing to configure)

1. Make sure this branch is pushed to GitHub.
2. Go to <https://railway.com> and sign in with GitHub.
3. **New Project** → **Deploy from GitHub repo** → pick this repository.
4. Railway asks which branch. Pick the branch you pushed.
5. It reads `railway.json`, installs what it needs, and starts. Nothing to fill in.
6. Open the service → **Settings** → **Networking** → **Generate Domain**.

That URL is the app. The first request may take a few seconds while the index
builds; after that it is instant. Railway checks `/api/health` to decide the
service is alive.

At this point everything works except **Agent** mode: definitions, battery
measurements, material properties, comparisons, trends, calculators, papers,
search and export. None of it calls anything outside the box.

## Part 2 — switch on Agent mode (two minutes)

Agent mode is the one part that needs an outside model. It is off until you
give it a key, and the interface says so rather than failing silently.

### Buying the key

1. Go to <https://platform.openai.com> and sign in, or create an account.
2. **Add money before you make a key.** Open **Settings → Billing**, add a
   payment method, then **Add to credit balance**. The minimum is $5. A key
   with no credit behind it answers every request with a 429 and the app
   reports that the agent could not be reached - the same symptom as having
   no key at all, for a completely different reason.
3. Open **API keys** in the left menu, then **Create new secret key**. Give
   it a name you will recognise, such as `graphene-agent`.
4. Copy it. It begins `sk-` and it is shown **once**; if you lose it, delete
   that key and make another.

### Putting it into Railway

5. In Railway, open the service → **Variables** → **New Variable**.
6. Add these two, and nothing else:

   | Name | Value |
   |---|---|
   | `LLM_PROVIDER` | `openai` |
   | `OPENAI_API_KEY` | the `sk-...` key you just copied |

7. **Delete `GROQ_API_KEY`** if it is still there. The application prefers
   the OpenAI key when both are present, so leaving it will not break
   anything, but a key nobody uses is a key nobody notices has leaked.
8. Railway redeploys on its own, which takes a minute or two.

### Checking it worked

9. Open `https://YOUR-APP.up.railway.app/api/agent/status` in a browser.
   It should say `"provider":"openai"`, `"model":"gpt-6.1-terra"` and
   `"configured":true`.
10. Open `https://YOUR-APP.up.railway.app/api/voice/status`. Both `listen`
    and `speak` should be `true`. One key does all three jobs: the thinking,
    the hearing and the speaking.
11. Ask one question in Agent mode. Then look at **Usage** on the OpenAI
    dashboard: it will show what that question actually cost, which is worth
    knowing before a demo rather than after one.

### What it costs

Measured against this application's own request - a 881-token instruction,
15 tool descriptions of 1,523 tokens re-sent every round, and 5 rounds -
one question bills about 25,970 tokens in and 1,140 out.

| Model | Per question | Per $1 |
|---|---|---|
| `gpt-6.1-terra` (default) | $0.032 | about 32 questions |
| `gpt-6-luna` | $0.003 | about 310 questions |

Spoken questions add about $0.006 for the hearing and the speaking together.
$5 of credit is roughly 150 questions on the default, or 1,500 on the cheaper
one. Set `LLM_MODEL` to `gpt-6-luna` to move down once the agent is answering
properly; it is not the default because the reason for leaving Groq was
unreliability, not cost.

### If you would rather stay on Groq

Agent mode needs Groq's paid tier - the free one allows 8,000 tokens a minute
and the tool list alone is 1,523 of them, re-sent every round, which is why
every question came back as "The agent could not be reached". Set
`LLM_PROVIDER` to `groq` and `GROQ_API_KEY` to a key on a paid plan and
nothing else changes. Instant mode is free and unlimited either way, and the
questions already answered replay with no key at all.

## Part 3 — the rest of the settings

All optional. Add them under **Variables** only if you want them.

| Variable | What it does |
|---|---|
| `OPENALEX_API_KEY` | Lets **Live** search reach new papers that are not yet in the library. Without it, live search is off and the stored library still answers. Free from <https://openalex.org/settings/api-key> |
| `ALLOWED_ORIGINS` | Comma-separated sites allowed to call the API from a browser. Set it to your Railway domain if you embed the app elsewhere |
| `AGENT_CONTEXT_CHARS` | How much the agent is allowed to hold at once. Lower it if you hit a rate limit, raise it on a paid tier |
| `AGENT_MAX_ROUNDS` | How many tool rounds the agent may take before it must answer. Default is enough |
| `DB_PATH` | Where the library file lives. Defaults to `data/research_agent.db` |

`PORT` is set by Railway. Do not set it yourself.

## Keeping the library fresh

Railway redeploys from the repository, so new data arrives through git. The
weekly GitHub Action in `.github/workflows/collect.yml` re-collects the papers,
re-extracts the measurements, runs the tests and the scorecard, and commits the
updated library only if every step passed. Point Railway at the same branch and
each refresh deploys itself.

That action needs the OpenAlex key as a repository secret: **Settings** →
**Secrets and variables** → **Actions** → **New repository secret**, named
`OPENALEX_API_KEY`.

## If something goes wrong

| What you see | What it means |
|---|---|
| Build fails on `pip install` | Railway picked the wrong Python. `runtime.txt` pins 3.11.9; check it was read |
| First page load is slow, then fine | Normal. The search index is being rebuilt once |
| Health check fails | The library file is missing from the deployment. Check `data/research_agent.db` is committed |
| Agent mode says it is unavailable | `LLM_PROVIDER` or the matching key is not set |
| Agent mode returns a rate-limit error | Groq's free tier. See Part 2 |

## Other hosts

The same repository runs anywhere that reads a `Procfile` (Render, Fly, Heroku)
and there is a `Dockerfile` for anywhere that does not. The only requirement is
that the start command binds to `$PORT`.

## Running it on your own machine

```bash
pip install -r requirements.txt
```

```bash
python -m uvicorn api:app --port 8000
```

Then open <http://localhost:8000>.
