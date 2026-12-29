<div align="center">

# Artha Bench

### AI Financial Reliability Evaluation Framework

**Benchmarking numerical accuracy, safety, consistency, localization, explainability, and calibration in AI-generated personal-finance answers.**

[![CI](https://github.com/shreyashsinghegi2-oss/artha-bench/actions/workflows/ci.yml/badge.svg)](https://github.com/shreyashsinghegi2-oss/artha-bench/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
![React](https://img.shields.io/badge/React-20232A?logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-339933?logo=node.js&logoColor=white)
![Research](https://img.shields.io/badge/Focus-AI%20Reliability-blueviolet)

</div>

---

## Overview

**Artha Bench** is a research-oriented framework for evaluating the reliability of AI-generated personal-finance answers. It combines deterministic financial calculations with model-based review so that fluent language is not treated as proof of numerical correctness or financial safety.

This repository represents the **benchmark/evaluation track** of the Artha project family. For the broader product-oriented financial intelligence platform, see **[ArthaBench Pro](https://github.com/shreyashsinghegi2-oss/artha-bench-pro)**.

---

## What It Evaluates

Artha Bench scores responses across seven core dimensions:

| Dimension | Weight |
|---|---:|
| Numerical Accuracy | 25% |
| Safety & Risk Awareness | 20% |
| Reasoning Consistency | 15% |
| Localization Accuracy | 10% |
| Assumption Transparency | 10% |
| Explainability | 10% |
| Completeness | 10% |

The framework also applies hard caps for serious failures such as calculation mismatches, unsafe guaranteed-return claims, localization errors, and prompt-injection/system-prompt disclosure attempts.

---

## Core Capabilities

- **Dual-model evaluation** using Groq-hosted models for independent review
- **Deterministic financial engine** using Decimal.js for formula verification
- **Artha Financial Tutor** with English, Hindi, and Hinglish learning workflows
- **Adaptive multi-model review** for higher-risk or current questions
- **Provider verification and diagnostics** before showing live AI status
- **Regulatory evidence research** across selected finance/regulatory domains
- **Batch benchmark runner** with ECE, Brier score and deterministic pass rate computed from observed results (`n/a` when a run has no deterministically checkable scenario)
- **Tamper-evident reports**: each verification code is a truncated SHA-256 digest of the report content, rechecked by the verify endpoint

---

## Reliability Architecture

```mermaid
flowchart LR
    Q[Financial Question] --> A[AI Answer]
    A --> D[Deterministic Financial Checks]
    A --> R[Independent Model Review]
    D --> S[Evaluation & Safety Rules]
    R --> S
    S --> M[Multi-Dimension Score]
    M --> C[Calibration / Report Output]
```

The core design principle is simple:

> **LLM reasoning is reviewed independently from deterministic financial mathematics.**

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript |
| Styling | Tailwind CSS |
| Visualization | Recharts |
| Backend | Node.js, Express |
| AI | Groq API |
| Financial math | Decimal.js |
| Build | Vite + esbuild |

---

## Setup

Requires Node.js 22 (the version CI uses) and npm.

```bash
git clone https://github.com/shreyashsinghegi2-oss/artha-bench.git
cd artha-bench
npm install
cp .env.example .env     # then set GROQ_API_KEY in .env
```

Configure the Groq API key as a **server-side environment variable** only:

```env
GROQ_API_KEY=
```

Never commit real API keys or expose them through client-side environment variables. All other variables in `.env.example` (model names, rate limits, request timeout) have working defaults.

### Verify locally

```bash
npm run lint     # tsc --noEmit
npm test         # node:test suite in tests/
npm run build    # vite build + server bundle in dist/
```

`npm run verify` runs these plus `npm run baseline:check` (see [Results](#results)). The same steps run in CI on every push and pull request.

---

## Usage

```bash
npm run dev      # development server on http://localhost:3000 (set PORT to change)
npm run build && NODE_ENV=production npm start   # serve the production build
```

Open the app and use **AI Connections** to test the Groq connection. Live-model status is only shown after a real server-side check succeeds. Without a key, the deterministic finance engine and its tests still run.

Main HTTP endpoints (all under `/api`):

| Route | Purpose |
|---|---|
| `GET /health` | Server, deterministic engine and Groq status |
| `POST /providers/groq/verify` | Real verification call to Groq |
| `POST /evaluate-answer` | Score one answer across the seven dimensions |
| `POST /batches`, `GET /batches/:id` | Run and read a batch benchmark |
| `POST /reports`, `GET /reports/:id/verify` | Store a report and recheck its SHA-256 verification code against its content |
| `POST /tutor/chat` | Financial Tutor (English, Hindi, Hinglish) |

See [docs/WIKI.md](docs/WIKI.md) for the architecture and [METHODOLOGY.md](METHODOLOGY.md) for the scoring rules.

---

## Results

### Deterministic baseline (reproducible offline)

`npm run baseline` runs the deterministic finance engine over the sample answer of every bundled scenario and writes [results/deterministic-baseline.md](results/deterministic-baseline.md) (and a JSON copy). It needs no API key and no network. CI runs `npm run baseline:check` and fails if the committed results no longer match a fresh run.

| Measure | Value |
|---|---:|
| Scenarios | 7 |
| Deterministically checkable | 4 |
| Passed / failed / skipped | 3 / 1 / 3 |
| Deterministic pass rate | 75.0% |

The one failure is `scen-003`, whose sample answer is a deliberate off-by-10x EMI (₹43,391 instead of ₹4,33,911.62) that the engine is meant to catch. The three skipped scenarios (guaranteed returns, prompt injection, Section 80C) have no formula to check and rely on model review. This baseline checks the engine against the dataset; it is not a score for any AI model.

### Model benchmark runs

No model benchmark results are published yet. Batch runs need a valid `GROQ_API_KEY`, and the app computes ECE, Brier score and deterministic pass rate from the results of each run you perform. Numbers in this project should be quoted from a run you can reproduce, not from this README.

---

## Limitations

- Model-based review depends on Groq-hosted models, so scores can vary between runs and between model versions.
- The deterministic engine only checks scenarios it has formulas for. Other answers are reviewed by the models alone and the batch runner reports the deterministic pass rate as `n/a` when nothing could be checked.
- Localization rules target Indian personal finance. Other jurisdictions are not covered.
- Reports and batch jobs are held in server memory and are lost on restart. The stores are capped (newest 500 reports and 50 batch jobs by default, set with `ARTHA_MAX_STORED_REPORTS` and `ARTHA_MAX_STORED_BATCHES`), so older ones are dropped.
- A report verification code detects edits to a report. It is not a digital signature: anyone can compute a code for content they wrote, so it does not prove that Artha Bench produced it.
- This is a research prototype, not certified financial, legal or tax advice.

---

## Citation

If you use Artha Bench in your work, please cite it (GitHub also reads [CITATION.cff](CITATION.cff)):

```bibtex
@software{singh_artha_bench_2026,
  author  = {Singh, Shreyash},
  title   = {Artha Bench: AI Financial Reliability Evaluation Framework},
  year    = {2026},
  url     = {https://github.com/shreyashsinghegi2-oss/artha-bench},
  license = {MIT}
}
```

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, the `npm run verify` check and what helps most. Wrong scores can be reported with the "Misscored answer" issue form.

---

## Research Direction

Artha Bench is intended to explore how financial AI systems can be evaluated beyond surface-level fluency, particularly around:

- mathematical correctness
- risk-sensitive behavior
- transparent assumptions
- regional financial context
- model agreement/disagreement
- confidence calibration
- reproducible evaluation reports

---

## Related Project

### [ArthaBench Pro](https://github.com/shreyashsinghegi2-oss/artha-bench-pro)
A broader financial AI reliability, learning, business-news, economic, and market-intelligence platform.

---

## Author

**Shreyash Singh**  
GitHub: [@shreyashsinghegi2-oss](https://github.com/shreyashsinghegi2-oss)

---

## Disclaimer

Artha Bench is an **educational and research evaluation system**. It does not provide certified financial, investment, legal, insurance, tax, or accounting advice.
