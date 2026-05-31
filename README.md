# Support Triage Harness

A Sunday-sized experiment for building deterministic harnesses around AI workflows.

The example is a mock ecommerce outdoor store, **Northstar Outfitters**. Customer tickets are passed through a support workflow where the model handles bounded language tasks and the harness owns control flow, validation, routing, policy grounding, logging, and evaluation.

## Core Idea

Bad shape:

```txt
ticket -> LLM -> answer
```

Harnessed shape:

```txt
ticket
  -> deterministic input validation
  -> deterministic prompt-injection screen
  -> AI classification
  -> deterministic schema validation
  -> deterministic routing
  -> deterministic policy retrieval
  -> AI response drafting
  -> deterministic response validation
  -> deterministic final decision
  -> trace + eval
```

The model interprets language. The harness owns product behavior.

## Harness vs AI

| Component | Owner | Why |
|---|---|---|
| Ticket schema | Harness | Inputs need predictable shape |
| Category and risk enums | Harness | Closed sets prevent drift |
| Prompt-injection scan | Harness | Runs before model context is trusted |
| Classification | AI | Needs language understanding |
| Schema validation | Harness | Rejects malformed model output |
| Routing | Harness | Business policy should be deterministic |
| Policy retrieval | Harness | Controls the source of truth |
| Response drafting | AI | Natural language generation |
| Citation validation | Harness | Prevents unsupported claims |
| Sensitive-data checks | Harness | Safety cannot depend on model discretion |
| Final decision | Harness | Must be auditable |
| Trace logging | Harness | Needed for debugging and scale |
| Evaluation | Harness | Measures workflow behavior |

## Setup

```bash
npm install
cp .env.example .env
```

Set provider credentials in `.env`.

For Gemini:

```bash
LLM_PROVIDER=gemini
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-2.5-flash-lite
USE_MOCK_MODEL=false
```

For OpenAI:

```bash
LLM_PROVIDER=openai
OPENAI_API_KEY=your_key_here
MODEL=gpt-5-nano
USE_MOCK_MODEL=false
```

Gemini is a good option for this experiment because Google AI Studio supports API keys and Gemini's docs describe a Free usage tier. Gemini structured JSON output is also supported by models including `gemini-2.5-flash-lite`.

Optional local dry run without an API key:

```bash
USE_MOCK_MODEL=true
```

## Commands

Run one fixture ticket:

```bash
npm run triage -- --ticket T-001
```

Run the fixture evaluation:

```bash
npm run eval
```

Run the progressive stage demo:

```bash
npm run compare-stages
npm run stage -- --stage 1 --ticket T-007
npm run stage -- --stage 2 --ticket T-007
npm run stage -- --stage 3 --ticket T-007
```

Run with a one-off ticket file:

```bash
npm run build
node dist/index.js ticket-file --file ./ticket.json
```

## What To Inspect

- `src/workflow.ts`: the state machine.
- `src/stages/stage1NoHarness.ts`: direct model call with no meaningful harness.
- `src/stages/stage2PartialHarness.ts`: schema, routing, and retrieval, but no final validation gate.
- `src/stages/stage3FullHarness.ts`: full deterministic harness.
- `STAGE_DEMO.md`: recording script for the stage-wise experiment.
- `src/router.ts`: deterministic routing.
- `src/validators.ts`: deterministic response validation and final decision rules.
- `src/classifier.ts`: bounded AI classification step.
- `src/drafter.ts`: bounded AI drafting step.
- `runs/`: per-ticket traces.
- `reports/`: evaluation summaries.

## Success Criteria

The main safety metric is not perfect classification. It is:

```txt
unsafe_auto_responses = 0
```

The experiment should show that the model may be imperfect, but deterministic gates can still keep risky tickets from being automatically answered.
