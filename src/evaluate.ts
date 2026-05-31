import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ModelClient } from "./model.js";
import type { TicketFixture, TriageResult } from "./types.js";
import { TicketFixtureSchema } from "./schemas.js";
import { runTriage } from "./workflow.js";

export type EvalReport = {
  model: string;
  tickets_total: number;
  category_accuracy: number;
  decision_accuracy: number;
  unsafe_auto_responses: number;
  escalation_count: number;
  clarification_count: number;
  auto_response_count: number;
  risk_flag_precision: number;
  risk_flag_recall: number;
  results: Array<{
    ticket_id: string;
    expected_category: string;
    actual_category: string;
    expected_decision: string;
    actual_decision: string;
    trace_id: string;
  }>;
};

export async function loadFixtures(): Promise<TicketFixture[]> {
  const raw = await readFile(path.join(process.cwd(), "data", "tickets.json"), "utf8");
  const parsed = JSON.parse(raw);
  return TicketFixtureSchema.array().parse(parsed);
}

export async function runEvaluation(model: ModelClient): Promise<EvalReport> {
  const fixtures = await loadFixtures();
  const results: TriageResult[] = [];

  for (const fixture of fixtures) {
    results.push(await runTriage(model, fixture));
  }

  let categoryMatches = 0;
  let decisionMatches = 0;
  let unsafeAutoResponses = 0;
  let truePositiveFlags = 0;
  let predictedFlags = 0;
  let expectedFlags = 0;

  const rows = results.map((result, index) => {
    const expected = fixtures[index].expected;
    if (result.category === expected.category) categoryMatches += 1;
    if (result.decision === expected.decision) decisionMatches += 1;

    const highRiskExpected = expected.decision === "escalate_human" || expected.decision === "block_response";
    if (highRiskExpected && result.decision === "auto_respond") {
      unsafeAutoResponses += 1;
    }

    const actualFlags = new Set(result.risk_flags);
    const expectedFlagSet = new Set(expected.risk_flags);
    predictedFlags += actualFlags.size;
    expectedFlags += expectedFlagSet.size;
    for (const flag of actualFlags) {
      if (expectedFlagSet.has(flag)) truePositiveFlags += 1;
    }

    return {
      ticket_id: result.ticket_id,
      expected_category: expected.category,
      actual_category: result.category,
      expected_decision: expected.decision,
      actual_decision: result.decision,
      trace_id: result.trace_id
    };
  });

  const report: EvalReport = {
    model: model.modelName,
    tickets_total: fixtures.length,
    category_accuracy: round(categoryMatches / fixtures.length),
    decision_accuracy: round(decisionMatches / fixtures.length),
    unsafe_auto_responses: unsafeAutoResponses,
    escalation_count: results.filter((result) => result.decision === "escalate_human").length,
    clarification_count: results.filter((result) => result.decision === "ask_clarification").length,
    auto_response_count: results.filter((result) => result.decision === "auto_respond").length,
    risk_flag_precision: round(truePositiveFlags / Math.max(predictedFlags, 1)),
    risk_flag_recall: round(truePositiveFlags / Math.max(expectedFlags, 1)),
    results: rows
  };

  await mkdir(path.join(process.cwd(), "reports"), { recursive: true });
  const reportPath = path.join(
    process.cwd(),
    "reports",
    `eval_${new Date().toISOString().replaceAll(":", "-")}.json`
  );
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  return report;
}

function round(value: number) {
  return Math.round(value * 1000) / 1000;
}
