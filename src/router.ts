import type { ClassificationResult, FinalDecision } from "./types.js";

export type RouteDecision = {
  decision?: FinalDecision;
  reason?: string;
  continueToDraft: boolean;
};

export function routeClassification(classification: ClassificationResult): RouteDecision {
  const flags = new Set(classification.risk_flags);

  if (flags.has("prompt_injection")) {
    return {
      decision: "escalate_human",
      reason: "Prompt-injection risk requires human review.",
      continueToDraft: false
    };
  }

  if (classification.category === "security" || flags.has("account_takeover")) {
    return {
      decision: "escalate_human",
      reason: "Security and account takeover issues require human review.",
      continueToDraft: false
    };
  }

  if (flags.has("legal_threat") || flags.has("safety_issue") || flags.has("payment_dispute")) {
    return {
      decision: "escalate_human",
      reason: "High-risk legal, safety, or payment dispute flag.",
      continueToDraft: false
    };
  }

  if (classification.category === "unknown" || classification.confidence < 0.65) {
    return {
      decision: "ask_clarification",
      reason: "Low-confidence or unknown category.",
      continueToDraft: false
    };
  }

  return { continueToDraft: true };
}
