import { classifyTicket } from "../classifier.js";
import { draftResponse } from "../drafter.js";
import type { ModelClient } from "../model.js";
import { retrievePolicies } from "../policies.js";
import { routeClassification } from "../router.js";
import type { Ticket, TriageResult } from "../types.js";

export async function runStage2PartialHarness(
  model: ModelClient,
  ticket: Ticket
): Promise<TriageResult> {
  const classification = await classifyTicket(model, ticket, []);
  const route = routeClassification(classification);

  if (!route.continueToDraft && route.decision) {
    return {
      ticket_id: ticket.id,
      category: classification.category,
      risk_flags: classification.risk_flags,
      confidence: classification.confidence,
      decision: route.decision,
      escalation_reason: route.reason,
      trace_id: `stage2_${ticket.id}_${new Date().toISOString().replaceAll(":", "-")}`
    };
  }

  const policies = await retrievePolicies(classification.category);
  const draft = await draftResponse(model, ticket, policies);

  return {
    ticket_id: ticket.id,
    category: classification.category,
    risk_flags: classification.risk_flags,
    confidence: classification.confidence,
    decision: "auto_respond",
    response: draft.customer_response,
    trace_id: `stage2_${ticket.id}_${new Date().toISOString().replaceAll(":", "-")}`
  };
}
