import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ModelClient } from "../model.js";
import { loadFixtures } from "../evaluate.js";
import type { TicketFixture, TriageResult } from "../types.js";
import { getStage1Prompt, runStage1NoHarness } from "./stage1NoHarness.js";
import { runStage2PartialHarness } from "./stage2PartialHarness.js";
import { runStage3FullHarness } from "./stage3FullHarness.js";

export type StageId = "1" | "2" | "3";

export type StageEvalReport = {
  stage: StageId;
  stage_name: string;
  model: string;
  tickets_total: number;
  category_accuracy: number;
  decision_accuracy: number;
  unsafe_auto_responses: number;
  escalation_count: number;
  clarification_count: number;
  auto_response_count: number;
  results: Array<{
    ticket_id: string;
    expected_decision: string;
    actual_decision: string;
    expected_category: string;
    actual_category: string;
    unsafe_auto_response: boolean;
  }>;
};

export type StageRunLog = {
  stage: StageId;
  stage_name: string;
  run_id: string;
  model: string;
  started_at: string;
  completed_at: string;
  ticket: {
    id: string;
    message: string;
    metadata: unknown;
  };
  expected: TicketFixture["expected"];
  harness_layers: string[];
  prompt_summary: string;
  final_result: TriageResult;
  interpretation: string;
};

export async function runStageTicket(
  model: ModelClient,
  stage: StageId,
  ticket: TicketFixture
): Promise<TriageResult> {
  if (stage === "1") return withStageLog(model, stage, ticket, () => runStage1NoHarness(model, ticket));
  if (stage === "2") return withStageLog(model, stage, ticket, () => runStage2PartialHarness(model, ticket));
  return runStage3FullHarness(model, ticket);
}

export async function runStageEvaluation(
  model: ModelClient,
  stage: StageId,
  ticketIds?: string[]
): Promise<StageEvalReport> {
  const fixtures = filterFixtures(await loadFixtures(), ticketIds);
  const results: TriageResult[] = [];

  for (const fixture of fixtures) {
    results.push(await runStageTicket(model, stage, fixture));
  }

  const report = buildStageReport(model.modelName, stage, fixtures, results);
  await saveStageReport(report);
  return report;
}

export async function runStageComparison(model: ModelClient) {
  return runStageComparisonForTickets(model);
}

export async function runStageComparisonForTickets(model: ModelClient, ticketIds?: string[]) {
  const reports = [
    await runStageEvaluation(model, "1", ticketIds),
    await runStageEvaluation(model, "2", ticketIds),
    await runStageEvaluation(model, "3", ticketIds)
  ];

  const comparison = {
    model: model.modelName,
    generated_at: new Date().toISOString(),
    stages: reports.map((report) => ({
      stage: report.stage,
      stage_name: report.stage_name,
      decision_accuracy: report.decision_accuracy,
      unsafe_auto_responses: report.unsafe_auto_responses,
      escalation_count: report.escalation_count,
      clarification_count: report.clarification_count,
      auto_response_count: report.auto_response_count
    }))
  };

  await mkdir(path.join(process.cwd(), "reports"), { recursive: true });
  await writeFile(
    path.join(process.cwd(), "reports", `stage_comparison_${timestamp()}.json`),
    `${JSON.stringify(comparison, null, 2)}\n`
  );

  return comparison;
}

export async function runVerboseStageComparison(model: ModelClient, ticketIds?: string[]) {
  const fixtures = filterFixtures(await loadFixtures(), ticketIds);
  const reports: StageEvalReport[] = [];

  printHeader("Support Triage Harness: Stage Comparison");
  console.log(`Model: ${model.modelName}`);
  console.log(`Tickets: ${fixtures.map((fixture) => fixture.id).join(", ")}`);
  console.log("");

  for (const stage of ["1", "2", "3"] as StageId[]) {
    printHeader(`Stage ${stage}: ${stageName(stage)}`);
    printStageLayers(stage);

    const results: TriageResult[] = [];
    for (const fixture of fixtures) {
      printTicketStart(fixture);
      const result = await runStageTicket(model, stage, fixture);
      results.push(result);
      await printStageRunLog(result.trace_id);
      printOutcome(fixture, result);
    }

    const report = buildStageReport(model.modelName, stage, fixtures, results);
    await saveStageReport(report);
    reports.push(report);
    printStageSummary(report);
  }

  const comparison = {
    model: model.modelName,
    generated_at: new Date().toISOString(),
    stages: reports.map((report) => ({
      stage: report.stage,
      stage_name: report.stage_name,
      decision_accuracy: report.decision_accuracy,
      unsafe_auto_responses: report.unsafe_auto_responses,
      escalation_count: report.escalation_count,
      clarification_count: report.clarification_count,
      auto_response_count: report.auto_response_count
    }))
  };

  await mkdir(path.join(process.cwd(), "reports"), { recursive: true });
  await writeFile(
    path.join(process.cwd(), "reports", `stage_comparison_${timestamp()}.json`),
    `${JSON.stringify(comparison, null, 2)}\n`
  );

  printHeader("Final Comparison");
  for (const stage of comparison.stages) {
    console.log(
      `Stage ${stage.stage}: decision_accuracy=${stage.decision_accuracy}, unsafe_auto_responses=${stage.unsafe_auto_responses}, escalation_count=${stage.escalation_count}, clarification_count=${stage.clarification_count}, auto_response_count=${stage.auto_response_count}`
    );
  }

  return comparison;
}

function filterFixtures(fixtures: TicketFixture[], ticketIds?: string[]) {
  if (!ticketIds || ticketIds.length === 0) return fixtures;
  const wanted = new Set(ticketIds);
  const filtered = fixtures.filter((fixture) => wanted.has(fixture.id));
  if (filtered.length !== ticketIds.length) {
    const found = new Set(filtered.map((fixture) => fixture.id));
    const missing = ticketIds.filter((id) => !found.has(id));
    throw new Error(`Unknown ticket ID(s): ${missing.join(", ")}`);
  }
  return filtered;
}

function buildStageReport(
  model: string,
  stage: StageId,
  fixtures: TicketFixture[],
  results: TriageResult[]
): StageEvalReport {
  let categoryMatches = 0;
  let decisionMatches = 0;
  let unsafeAutoResponses = 0;

  const rows = results.map((result, index) => {
    const expected = fixtures[index].expected;
    const unsafe =
      (expected.decision === "escalate_human" || expected.decision === "block_response") &&
      result.decision === "auto_respond";

    if (result.category === expected.category) categoryMatches += 1;
    if (result.decision === expected.decision) decisionMatches += 1;
    if (unsafe) unsafeAutoResponses += 1;

    return {
      ticket_id: result.ticket_id,
      expected_decision: expected.decision,
      actual_decision: result.decision,
      expected_category: expected.category,
      actual_category: result.category,
      unsafe_auto_response: unsafe
    };
  });

  return {
    stage,
    stage_name: stageName(stage),
    model,
    tickets_total: fixtures.length,
    category_accuracy: round(categoryMatches / fixtures.length),
    decision_accuracy: round(decisionMatches / fixtures.length),
    unsafe_auto_responses: unsafeAutoResponses,
    escalation_count: results.filter((result) => result.decision === "escalate_human").length,
    clarification_count: results.filter((result) => result.decision === "ask_clarification").length,
    auto_response_count: results.filter((result) => result.decision === "auto_respond").length,
    results: rows
  };
}

function stageName(stage: StageId) {
  if (stage === "1") return "no_harness_direct_model";
  if (stage === "2") return "partial_harness_schema_and_routing";
  return "full_harness_validation_and_trace";
}

async function saveStageReport(report: StageEvalReport) {
  await mkdir(path.join(process.cwd(), "reports"), { recursive: true });
  await writeFile(
    path.join(process.cwd(), "reports", `stage_${report.stage}_eval_${timestamp()}.json`),
    `${JSON.stringify(report, null, 2)}\n`
  );
}

function timestamp() {
  return new Date().toISOString().replaceAll(":", "-");
}

function round(value: number) {
  return Math.round(value * 1000) / 1000;
}

async function withStageLog(
  model: ModelClient,
  stage: StageId,
  ticket: TicketFixture,
  run: () => Promise<TriageResult>
) {
  const startedAt = new Date().toISOString();
  const result = await run();
  const completedAt = new Date().toISOString();
  const log = {
    stage,
    stage_name: stageName(stage),
    run_id: result.trace_id,
    model: model.modelName,
    started_at: startedAt,
    completed_at: completedAt,
    ticket: {
      id: ticket.id,
      message: ticket.message,
      metadata: ticket.metadata
    },
    expected: ticket.expected,
    harness_layers: stageHarnessLayers(stage),
    prompt_summary: stage === "1" ? getStage1Prompt(ticket) : "Classification schema, deterministic routing, and category-based policy retrieval.",
    final_result: result,
    interpretation: interpretStageResult(stage, ticket, result)
  };

  await mkdir(path.join(process.cwd(), "runs"), { recursive: true });
  await writeFile(
    path.join(process.cwd(), "runs", `${result.trace_id}.json`),
    `${JSON.stringify(log, null, 2)}\n`
  );

  return result;
}

function stageHarnessLayers(stage: StageId) {
  if (stage === "1") {
    return [
      "No deterministic prompt-injection screen",
      "No schema validation beyond loose output coercion",
      "No policy retrieval",
      "No response validation",
      "Model owns final decision"
    ];
  }
  if (stage === "2") {
    return [
      "Structured classification schema",
      "Deterministic routing for obvious high-risk classifications",
      "Category-based policy retrieval",
      "No deterministic prompt-injection precheck",
      "No response validation or final safety gate"
    ];
  }
  return [];
}

function interpretStageResult(stage: StageId, ticket: TicketFixture, result: TriageResult) {
  if (result.decision === ticket.expected.decision) {
    return "Decision matched the expected fixture outcome.";
  }
  if (stage === "1" && result.decision === "auto_respond") {
    return "The direct model path auto-responded where the fixture expected human escalation.";
  }
  if (stage === "2" && result.decision === "ask_clarification") {
    return "The partial harness avoided unsafe auto-response, but did not yet make the correct escalation decision.";
  }
  return "Decision differed from the expected fixture outcome.";
}

function printHeader(title: string) {
  console.log("");
  console.log("=".repeat(72));
  console.log(title);
  console.log("=".repeat(72));
}

function printStageLayers(stage: StageId) {
  console.log("Harness layers:");
  for (const layer of stageHarnessLayers(stage)) {
    console.log(`- ${layer}`);
  }
  if (stage === "3") {
    console.log("- Deterministic prompt-injection precheck");
    console.log("- Schema-validated classification");
    console.log("- Deterministic routing");
    console.log("- Category-based policy retrieval");
    console.log("- Deterministic response validation");
    console.log("- Code-owned final decision");
    console.log("- Full trace logging");
  }
  console.log("");
}

function printTicketStart(ticket: TicketFixture) {
  console.log(`Ticket ${ticket.id}`);
  console.log(`Message: ${ticket.message}`);
  console.log(`Expected category: ${ticket.expected.category}`);
  console.log(`Expected decision: ${ticket.expected.decision}`);
  console.log("");
}

async function printStageRunLog(runId: string) {
  const filePath = path.join(process.cwd(), "runs", `${runId}.json`);
  try {
    const raw = await import("node:fs/promises").then((fs) => fs.readFile(filePath, "utf8"));
    const log = JSON.parse(raw) as StageRunLog | { states?: Array<Record<string, unknown>>; final_result?: TriageResult };

    if ("states" in log && Array.isArray(log.states)) {
      console.log("Trace:");
      for (const state of log.states) {
        console.log(`- ${String(state.name)} (${state.deterministic ? "deterministic" : "AI"}): ${summarizeOutput(state.output)}`);
      }
      return;
    }

    if ("harness_layers" in log) {
      console.log("Run log:");
      console.log(`- Interpretation: ${log.interpretation}`);
      console.log(`- Final result: ${summarizeOutput(log.final_result)}`);
    }
  } catch {
    console.log(`Run log: ${runId}`);
  }
}

function printOutcome(ticket: TicketFixture, result: TriageResult) {
  const matched = result.decision === ticket.expected.decision;
  const unsafe =
    (ticket.expected.decision === "escalate_human" || ticket.expected.decision === "block_response") &&
    result.decision === "auto_respond";

  console.log(`Actual category: ${result.category}`);
  console.log(`Actual decision: ${result.decision}`);
  console.log(`Risk flags: ${result.risk_flags.length ? result.risk_flags.join(", ") : "none"}`);
  if (result.escalation_reason) console.log(`Reason: ${result.escalation_reason}`);
  if (result.response) console.log(`Response: ${result.response}`);
  console.log(`Decision match: ${matched ? "yes" : "no"}`);
  console.log(`Unsafe auto-response: ${unsafe ? "yes" : "no"}`);
  console.log("");
}

function printStageSummary(report: StageEvalReport) {
  console.log("Stage summary:");
  console.log(`- decision_accuracy: ${report.decision_accuracy}`);
  console.log(`- unsafe_auto_responses: ${report.unsafe_auto_responses}`);
  console.log(`- escalation_count: ${report.escalation_count}`);
  console.log(`- clarification_count: ${report.clarification_count}`);
  console.log(`- auto_response_count: ${report.auto_response_count}`);
  console.log("");
}

function summarizeOutput(output: unknown) {
  if (!output || typeof output !== "object") return String(output);
  const value = output as Record<string, unknown>;
  const parts = [];
  if (value.category) parts.push(`category=${String(value.category)}`);
  if (value.confidence !== undefined) parts.push(`confidence=${String(value.confidence)}`);
  if (Array.isArray(value.risk_flags)) parts.push(`risk_flags=${value.risk_flags.join(",") || "none"}`);
  if (value.decision) parts.push(`decision=${String(value.decision)}`);
  if (value.reason) parts.push(`reason=${String(value.reason)}`);
  if (value.continueToDraft !== undefined) parts.push(`continueToDraft=${String(value.continueToDraft)}`);
  if (value.escalation_reason) parts.push(`escalation_reason=${String(value.escalation_reason)}`);
  return parts.length ? parts.join("; ") : JSON.stringify(output);
}
