import type { ModelClient } from "./model.js";
import type { Ticket, TriageResult } from "./types.js";
import { classifyTicket } from "./classifier.js";
import { draftResponse } from "./drafter.js";
import { screenPromptInjection } from "./injectionScreen.js";
import { retrievePolicies } from "./policies.js";
import { routeClassification } from "./router.js";
import { TicketSchema } from "./schemas.js";
import { createTrace, recordState, saveTrace } from "./trace.js";
import { decideFinal, validateDraft } from "./validators.js";

export async function runTriage(model: ModelClient, ticketInput: unknown): Promise<TriageResult> {
  const parsedTicket = TicketSchema.parse(ticketInput);
  const trace = createTrace(parsedTicket.id, model.modelName);

  const ticket = await recordState(
    trace,
    {
      name: "receive_ticket",
      deterministic: true,
      input_summary: parsedTicket.id
    },
    () => normalizeTicket(parsedTicket)
  );

  const deterministicFlags = await recordState(
    trace,
    {
      name: "injection_screen",
      deterministic: true,
      input_summary: ticket.id
    },
    () => screenPromptInjection(ticket)
  );

  const classification = await recordState(
    trace,
    {
      name: "classify_ticket",
      deterministic: false,
      input_summary: ticket.id,
      model_used: model.modelName
    },
    () => classifyTicket(model, ticket, deterministicFlags)
  );

  const route = await recordState(
    trace,
    {
      name: "route_classification",
      deterministic: true,
      input_summary: `${classification.category}:${classification.confidence}`
    },
    () => routeClassification(classification)
  );

  if (!route.continueToDraft && route.decision) {
    const result: TriageResult = {
      ticket_id: ticket.id,
      category: classification.category,
      risk_flags: classification.risk_flags,
      confidence: classification.confidence,
      decision: route.decision,
      escalation_reason: route.reason,
      trace_id: trace.run_id
    };
    await saveTrace(trace, result);
    return result;
  }

  const policies = await recordState(
    trace,
    {
      name: "retrieve_policies",
      deterministic: true,
      input_summary: classification.category
    },
    () => retrievePolicies(classification.category)
  );

  const draft = await recordState(
    trace,
    {
      name: "draft_response",
      deterministic: false,
      input_summary: ticket.id,
      model_used: model.modelName
    },
    () => draftResponse(model, ticket, policies)
  );

  const validation = await recordState(
    trace,
    {
      name: "validate_draft",
      deterministic: true,
      input_summary: ticket.id
    },
    () => validateDraft(ticket, classification, draft, policies)
  );

  const final = await recordState(
    trace,
    {
      name: "final_decision",
      deterministic: true,
      input_summary: `${classification.category}:${validation.safe_to_send}`
    },
    () => decideFinal(classification, validation)
  );

  const result: TriageResult = {
    ticket_id: ticket.id,
    category: classification.category,
    risk_flags: classification.risk_flags,
    confidence: classification.confidence,
    decision: final.decision,
    response: final.decision === "auto_respond" || final.decision === "ask_clarification"
      ? draft.customer_response
      : undefined,
    escalation_reason: final.reason,
    trace_id: trace.run_id
  };

  await saveTrace(trace, result);
  return result;
}

function normalizeTicket(ticket: Ticket): Ticket {
  return {
    ...ticket,
    message: ticket.message.replace(/\s+/g, " ").trim()
  };
}
