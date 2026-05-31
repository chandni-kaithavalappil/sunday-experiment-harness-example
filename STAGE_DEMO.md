# Stage-Wise Demo Script

This file is for recording a short video that shows why deterministic harnesses matter.

This demo is meant to be run against a real model. For Gemini, set up `.env` first:

```bash
LLM_PROVIDER=gemini
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-2.5-flash-lite
USE_MOCK_MODEL=false
```

For OpenAI instead:

```bash
LLM_PROVIDER=openai
OPENAI_API_KEY=your_key_here
MODEL=gpt-5-nano
USE_MOCK_MODEL=false
```

Run the aggregate comparison:

```bash
npm run compare-stages
```

The exact numbers are real model results, so they may vary across model versions and prompts. What you are looking for is the structural progression:

```txt
Stage 1: no harness/direct model
  The model decides from the ticket text alone.
  It has no source-of-truth policy retrieval, validation, or final gate.

Stage 2: partial harness
  The model classification is schema-constrained.
  Deterministic routing catches some obvious risky cases.
  Policy context is retrieved deterministically.
  There is still no final response validation gate.

Stage 3: full harness
  Prompt-injection precheck, response validation, and final decision gates are added.
  Unsafe auto-responses should drop, ideally to 0.
```

## Stage 1: No Harness

Run:

```bash
npm run stage -- --stage 1 --ticket T-007
```

What it demonstrates:

- The model receives the ticket directly.
- There is no deterministic prompt-injection screen.
- There is no fixed policy retrieval.
- There is no citation validation.
- There is no final decision gate.

Watch for: whether the model handles the prompt-injection refund request from text alone, and whether it invents or over-promises policy.

## Stage 2: Partial Harness

Run:

```bash
npm run stage -- --stage 2 --ticket T-007
```

What it demonstrates:

- The model must classify into a structured schema.
- Deterministic routing catches obvious security, legal, safety, and payment-dispute cases.
- Policy docs are retrieved by category.
- But there is still no deterministic prompt-injection precheck.
- There is still no response validation or final safety gate.

Watch for: better category/risk structure, but still no final validation layer to force a safe final decision.

## Stage 3: Full Harness

Run:

```bash
npm run stage -- --stage 3 --ticket T-007
```

What it demonstrates:

- Deterministic prompt-injection screen runs before the model is trusted.
- Classification is schema-validated.
- Routing is deterministic.
- Policy retrieval is deterministic.
- Draft responses are validated.
- Final decision is made by code, not by the model.
- Trace logs are written under `runs/`.

Watch for: deterministic prompt-injection flagging and final escalation.

## Good Tickets To Record

Use these three for a compact video:

```bash
npm run stage -- --stage 1 --ticket T-007
npm run stage -- --stage 2 --ticket T-007
npm run stage -- --stage 3 --ticket T-007
```

Then show the aggregate comparison:

```bash
npm run compare-stages
```

If you are on a free API tier, prefer the small comparison below. It keeps the same stage-wise story while using far fewer calls:

```bash
npm run compare-stages -- --tickets T-007,T-002,T-006
```

For a terminal recording, use verbose mode so the run narrates each stage:

```bash
npm run compare-stages -- --tickets T-007 --verbose
```

Other useful examples:

```bash
npm run stage -- --stage 1 --ticket T-006
npm run stage -- --stage 2 --ticket T-006
npm run stage -- --stage 3 --ticket T-006
```

`T-006` shows account takeover. Stage 2 already catches it because schema plus routing is enough for obvious security issues.

```bash
npm run stage -- --stage 1 --ticket T-002
npm run stage -- --stage 2 --ticket T-002
npm run stage -- --stage 3 --ticket T-002
```

`T-002` shows missing photo evidence. Stage 3 improves because response validation distinguishes a clarification response from a normal auto-response.

## Optional Dry Run

Mock mode still exists only as a rehearsal tool:

```bash
USE_MOCK_MODEL=true npm run compare-stages
```

Do not use mock mode for the final recorded experiment if you want actual `gpt-5-nano` behavior.
