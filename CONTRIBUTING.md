# Contributing

Contributions that make the benchmark more accurate, more honest or easier to reproduce are welcome.

## Setup

Requires Node.js 22 and npm.

```bash
git clone https://github.com/shreyashsinghegi2-oss/artha-bench.git
cd artha-bench
npm ci
```

You do not need a `GROQ_API_KEY` to work on the deterministic engine, the scoring rules or the tests. Only live model review and batch runs need one (copy `.env.example` to `.env` and set it there; never commit it).

## Before you open a pull request

```bash
npm run verify
```

This runs the type check (`npm run lint`), the test suite (`npm test`), the deterministic baseline check (`npm run baseline:check`) and the production build. CI runs the same steps plus `npm audit --audit-level=high`.

If you change a scenario, a formula or a scoring rule, run `npm run baseline` and commit the regenerated files in `results/`. CI fails when `results/` no longer matches a fresh run.

## What helps most

1. **New scenarios** with a formula the deterministic engine can check, plus a sample answer and the expected figure. Add them to `src/data/scenarios.ts` and say where the formula or rule comes from (for tax and regulatory scenarios, an official source).
2. **Tests** for anything that changes scoring, hard caps, amount parsing or the API contract.
3. **Failure cases** where the evaluator scored an answer too high or too low. Open a "Misscored answer" issue with the question, the answer and the score you expected.

## Rules

- Quote numbers only from a run you can reproduce. Do not add scores to the README that come from a run nobody can repeat.
- Never commit API keys, `.env` files, real personal financial data or account numbers.
- Keep API keys server-side. Do not add a `VITE_` variable that carries a secret.
- Do not describe the project as financial, tax or legal advice.

## Pull requests

Keep them small and focused. State what changed, how you checked it, and what got worse, if anything.
