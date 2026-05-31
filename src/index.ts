import "dotenv/config";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createModelClient } from "./model.js";
import { loadFixtures, runEvaluation } from "./evaluate.js";
import {
  runStageComparison,
  runStageComparisonForTickets,
  runStageEvaluation,
  runStageTicket,
  runVerboseStageComparison,
  type StageId
} from "./stages/evaluateStages.js";
import { runTriage } from "./workflow.js";

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const model = createModelClient();

  if (command === "triage") {
    const ticketId = readArg(args, "--ticket") ?? "T-001";
    const fixtures = await loadFixtures();
    const fixture = fixtures.find((item) => item.id === ticketId);
    if (!fixture) {
      throw new Error(`Unknown ticket ID: ${ticketId}`);
    }

    const result = await runTriage(model, fixture);
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === "eval") {
    const report = await runEvaluation(model);
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  if (command === "stage") {
    const stage = readStage(args);
    const ticketId = readArg(args, "--ticket") ?? "T-007";
    const fixtures = await loadFixtures();
    const fixture = fixtures.find((item) => item.id === ticketId);
    if (!fixture) {
      throw new Error(`Unknown ticket ID: ${ticketId}`);
    }

    const result = await runStageTicket(model, stage, fixture);
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (command === "eval-stage") {
    const stage = readStage(args);
    const report = await runStageEvaluation(model, stage, readTickets(args));
    console.log(JSON.stringify(report, null, 2));
    return;
  }

  if (command === "compare-stages") {
    const tickets = readTickets(args);
    const comparison = hasFlag(args, "--verbose")
      ? await runVerboseStageComparison(model, tickets.length > 0 ? tickets : undefined)
      : tickets.length > 0
      ? await runStageComparisonForTickets(model, tickets)
      : await runStageComparison(model);
    console.log(JSON.stringify(comparison, null, 2));
    return;
  }

  if (command === "ticket-file") {
    const file = readArg(args, "--file");
    if (!file) {
      throw new Error("Pass --file path/to/ticket.json");
    }
    const raw = await readFile(path.resolve(file), "utf8");
    const result = await runTriage(model, JSON.parse(raw));
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  console.log(`Usage:
  npm run triage -- --ticket T-001
  npm run eval
  npm run stage -- --stage 1 --ticket T-007
  npm run eval-stage -- --stage 2
  npm run compare-stages
  npm run compare-stages -- --tickets T-007,T-002,T-006
  npm run compare-stages -- --tickets T-007 --verbose
  node dist/index.js ticket-file --file ./ticket.json

Environment:
  OPENAI_API_KEY=...
  MODEL=gpt-5-nano
  USE_MOCK_MODEL=true # optional local dry run
`);
}

function readArg(args: string[], name: string) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

function readStage(args: string[]): StageId {
  const stage = readArg(args, "--stage") ?? "1";
  if (stage === "1" || stage === "2" || stage === "3") {
    return stage;
  }
  throw new Error("--stage must be 1, 2, or 3");
}

function readTickets(args: string[]) {
  const raw = readArg(args, "--tickets");
  return raw ? raw.split(",").map((id) => id.trim()).filter(Boolean) : [];
}

function hasFlag(args: string[], name: string) {
  return args.includes(name);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
