import type { ModelClient } from "../model.js";
import type { Ticket, TriageResult } from "../types.js";
import { runTriage } from "../workflow.js";

export async function runStage3FullHarness(
  model: ModelClient,
  ticket: Ticket
): Promise<TriageResult> {
  return runTriage(model, ticket);
}
