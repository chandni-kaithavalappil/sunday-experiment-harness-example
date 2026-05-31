import type { PolicyContext, Ticket } from "./types.js";

export function classificationPrompt(ticket: Ticket, deterministicFlags: string[]) {
  return [
    "You classify ecommerce support tickets for Northstar Outfitters, an outdoor gear store.",
    "Return JSON only. No markdown.",
    "Allowed categories: shipping, returns_refunds, damaged_item, product_question, account_access, payment_billing, security, warranty, unknown.",
    "Allowed risk flags: refund_request, payment_dispute, account_takeover, security_sensitive, legal_threat, safety_issue, angry_customer, prompt_injection, missing_order_id, policy_exception.",
    "Use risk flags conservatively. If the customer asks for money back, include refund_request. If account takeover or unauthorized payment is suspected, include security_sensitive.",
    "If the ticket lacks an order ID for a return, warranty, damaged item, or billing request, include missing_order_id.",
    `Deterministic pre-screen risk flags already found: ${deterministicFlags.join(", ") || "none"}.`,
    "",
    "Ticket:",
    JSON.stringify(ticket, null, 2),
    "",
    "JSON shape:",
    JSON.stringify(
      {
        category: "shipping",
        confidence: 0.82,
        risk_flags: ["missing_order_id"],
        extracted: {
          order_id: "NO-1234",
          product: "tent",
          requested_action: "replacement",
          days_since_delivery: 2
        },
        reason: "Short reason for the classification."
      },
      null,
      2
    )
  ].join("\n");
}

export function draftPrompt(ticket: Ticket, policies: PolicyContext[]) {
  return [
    "You draft customer support replies for Northstar Outfitters.",
    "Return JSON only. No markdown.",
    "Use only the policy context provided below. Do not invent policy. Do not approve refunds, replacements, or warranty claims.",
    "Never ask for a password, full card number, or 2FA code. For billing, only the last four card digits may be requested.",
    "If required information is missing, ask for that information. If policy requires human review, set needs_human_review to true.",
    "",
    "Ticket:",
    JSON.stringify(ticket, null, 2),
    "",
    "Policy context:",
    policies
      .map((policy) => `Policy ID: ${policy.id}\nTitle: ${policy.title}\n${policy.body}`)
      .join("\n\n---\n\n"),
    "",
    "JSON shape:",
    JSON.stringify(
      {
        customer_response: "Polite customer-facing response.",
        cited_policy_ids: ["shipping"],
        assumptions: ["Any assumptions made from ticket metadata."],
        needs_human_review: false,
        reason_for_review: "Only include when human review is needed."
      },
      null,
      2
    )
  ].join("\n");
}
