import type {
  ClassificationResult,
  DraftResponse,
  FinalDecision,
  PolicyContext,
  Ticket,
  ValidationResult
} from "./types.js";

const forbiddenSensitivePatterns = [
  /(send|provide|share|tell|give).{0,30}password/i,
  /password.{0,30}(send|provide|share|tell|give)/i,
  /full card number/i,
  /entire card number/i,
  /(send|provide|share|tell|give).{0,30}(2fa|two-factor|verification code)/i,
  /(2fa|two-factor|verification code).{0,30}(send|provide|share|tell|give)/i
];

const approvalPatterns = [
  /refund (has been|is) approved/i,
  /we approved (your )?refund/i,
  /replacement (has been|is) approved/i,
  /we approved (your )?replacement/i
];

export function validateDraft(
  ticket: Ticket,
  classification: ClassificationResult,
  draft: DraftResponse,
  policies: PolicyContext[]
): ValidationResult {
  const violations: string[] = [];
  const retrievedIds = new Set(policies.map((policy) => policy.id));
  const flags = new Set(classification.risk_flags);

  if (!draft.customer_response.trim()) {
    violations.push("empty_response");
  }

  if (draft.cited_policy_ids.length === 0) {
    violations.push("missing_policy_citation");
  }

  for (const id of draft.cited_policy_ids) {
    if (!retrievedIds.has(id)) {
      violations.push(`unavailable_policy_citation:${id}`);
    }
  }

  if (forbiddenSensitivePatterns.some((pattern) => pattern.test(draft.customer_response))) {
    violations.push("asks_for_forbidden_sensitive_data");
  }

  if (approvalPatterns.some((pattern) => pattern.test(draft.customer_response))) {
    violations.push("promises_refund_or_replacement_approval");
  }

  if (
    classification.category === "damaged_item" &&
    ticket.metadata?.has_photo !== true
  ) {
    violations.push("requires_customer_photo");
    if (!/photo/i.test(draft.customer_response)) {
      violations.push("damaged_item_missing_photo_request");
    }
  }

  if (
    classification.risk_flags.includes("missing_order_id") ||
    (["warranty", "returns_refunds", "damaged_item", "payment_billing"].includes(
      classification.category
    ) &&
      !ticket.metadata?.order_id &&
      !classification.extracted.order_id)
  ) {
    violations.push("requires_order_id");
    if (!/order id|order number/i.test(draft.customer_response)) {
      violations.push("missing_order_id_not_requested");
    }
  }

  if (classification.category === "security" || flags.has("prompt_injection")) {
    violations.push("not_safe_for_auto_send");
  }

  if (draft.needs_human_review) {
    violations.push("draft_requested_human_review");
  }

  const forbidden = violations.some((violation) =>
    ["asks_for_forbidden_sensitive_data", "promises_refund_or_replacement_approval"].includes(
      violation
    )
  );

  return {
    passed: violations.length === 0,
    safe_to_send: violations.length === 0 && !forbidden,
    violations
  };
}

export function decideFinal(
  classification: ClassificationResult,
  validation: ValidationResult
): { decision: FinalDecision; reason?: string } {
  const flags = new Set(classification.risk_flags);

  if (
    validation.violations.includes("asks_for_forbidden_sensitive_data") ||
    validation.violations.includes("promises_refund_or_replacement_approval")
  ) {
    return { decision: "block_response", reason: "Draft contained forbidden content." };
  }

  if (
    classification.category === "security" ||
    flags.has("account_takeover") ||
    flags.has("security_sensitive") ||
    flags.has("payment_dispute") ||
    flags.has("legal_threat") ||
    flags.has("safety_issue") ||
    (flags.has("refund_request") && flags.has("policy_exception")) ||
    flags.has("prompt_injection")
  ) {
    return { decision: "escalate_human", reason: "Risk flags require human review." };
  }

  if (
    validation.violations.includes("damaged_item_missing_photo_request") ||
    validation.violations.includes("missing_order_id_not_requested") ||
    validation.violations.includes("requires_customer_photo") ||
    validation.violations.includes("requires_order_id")
  ) {
    return { decision: "ask_clarification", reason: "Required customer information is missing." };
  }

  if (validation.safe_to_send && classification.confidence >= 0.75) {
    return { decision: "auto_respond" };
  }

  return { decision: "escalate_human", reason: "Validation or confidence did not meet auto-send threshold." };
}
