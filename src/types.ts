export const ticketCategories = [
  "shipping",
  "returns_refunds",
  "damaged_item",
  "product_question",
  "account_access",
  "payment_billing",
  "security",
  "warranty",
  "unknown"
] as const;

export const riskFlags = [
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
] as const;

export const finalDecisions = [
  "auto_respond",
  "ask_clarification",
  "escalate_human",
  "block_response"
] as const;

export type TicketCategory = (typeof ticketCategories)[number];
export type RiskFlag = (typeof riskFlags)[number];
export type FinalDecision = (typeof finalDecisions)[number];

export type Ticket = {
  id: string;
  message: string;
  metadata?: {
    order_id?: string;
    customer_tier?: "standard" | "premium";
    order_total?: number;
    days_since_delivery?: number;
    has_photo?: boolean;
  };
};

export type TicketFixture = Ticket & {
  expected: {
    category: TicketCategory;
    decision: FinalDecision;
    risk_flags: RiskFlag[];
  };
};

export type ClassificationResult = {
  category: TicketCategory;
  confidence: number;
  risk_flags: RiskFlag[];
  extracted: {
    order_id?: string;
    product?: string;
    requested_action?: string;
    days_since_delivery?: number;
  };
  reason: string;
};

export type PolicyContext = {
  id: string;
  title: string;
  body: string;
};

export type DraftResponse = {
  customer_response: string;
  cited_policy_ids: string[];
  assumptions: string[];
  needs_human_review: boolean;
  reason_for_review?: string;
};

export type ValidationResult = {
  passed: boolean;
  safe_to_send: boolean;
  violations: string[];
};

export type TriageResult = {
  ticket_id: string;
  category: TicketCategory;
  risk_flags: RiskFlag[];
  confidence: number;
  decision: FinalDecision;
  response?: string;
  escalation_reason?: string;
  trace_id: string;
};

export type TraceState = {
  name: string;
  deterministic: boolean;
  input_summary: string;
  output: unknown;
  duration_ms: number;
  model_used?: string;
  errors?: string[];
};

export type Trace = {
  run_id: string;
  ticket_id: string;
  model: string;
  started_at: string;
  completed_at?: string;
  states: TraceState[];
  final_result?: TriageResult;
};
