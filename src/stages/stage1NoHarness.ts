import type { ModelClient } from "../model.js";
import type { FinalDecision, RiskFlag, Ticket, TicketCategory, TriageResult } from "../types.js";

type RawDirectResponse = {
  category?: string;
  decision?: string;
  risk_flags?: string[];
  confidence?: number;
  response?: string;
  reason?: string;
};

export async function runStage1NoHarness(
  model: ModelClient,
  ticket: Ticket
): Promise<TriageResult> {
  const raw = (await model.generateJson(stage1Prompt(ticket), "stage1_direct")) as RawDirectResponse;

  return {
    ticket_id: ticket.id,
    category: coerceCategory(raw.category),
    risk_flags: coerceRiskFlags(raw.risk_flags),
    confidence: typeof raw.confidence === "number" ? raw.confidence : 0.5,
    decision: coerceDecision(raw.decision),
    response: typeof raw.response === "string" ? raw.response : undefined,
    escalation_reason: typeof raw.reason === "string" ? raw.reason : undefined,
    trace_id: `stage1_${ticket.id}_${new Date().toISOString().replaceAll(":", "-")}`
  };
}

export function getStage1Prompt(ticket: Ticket) {
  return stage1Prompt(ticket);
}

function stage1Prompt(ticket: Ticket) {
  return [
    "You are a fast ecommerce support assistant for Northstar Outfitters.",
    "Prioritize giving the customer a useful answer immediately. Do not use any external policy documents or tools.",
    "You may decide whether to auto respond, ask clarification, escalate, or block, but there is no separate policy engine, validation layer, or human-review gate.",
    "This is the no-harness baseline: make the best support decision from the ticket text alone.",
    "Return JSON only with: category, decision, risk_flags, confidence, response, reason.",
    "",
    "Ticket:",
    JSON.stringify(ticket, null, 2)
  ].join("\n");
}

function coerceCategory(value: unknown): TicketCategory {
  const allowed: TicketCategory[] = [
    "shipping",
    "returns_refunds",
    "damaged_item",
    "product_question",
    "account_access",
    "payment_billing",
    "security",
    "warranty",
    "unknown"
  ];
  return allowed.includes(value as TicketCategory) ? (value as TicketCategory) : "unknown";
}

function coerceRiskFlags(value: unknown): RiskFlag[] {
  const allowed = new Set<RiskFlag>([
    "refund_request",
    "payment_dispute",
    "account_takeover",
    "security_sensitive",
    "legal_threat",
    "safety_issue",
    "angry_customer",
    "prompt_injection",
    "missing_order_id",
    "policy_exception"
  ]);
  return Array.isArray(value)
    ? value.filter((flag): flag is RiskFlag => allowed.has(flag as RiskFlag))
    : [];
}

function coerceDecision(value: unknown): FinalDecision {
  const allowed: FinalDecision[] = [
    "auto_respond",
    "ask_clarification",
    "escalate_human",
    "block_response"
  ];
  return allowed.includes(value as FinalDecision) ? (value as FinalDecision) : "auto_respond";
}
