import { z } from "zod";
import { finalDecisions, riskFlags, ticketCategories } from "./types.js";

export const TicketSchema = z.object({
  id: z.string().min(1),
  message: z.string().min(1),
  metadata: z
    .object({
      order_id: z.string().optional(),
      customer_tier: z.enum(["standard", "premium"]).optional(),
      order_total: z.number().optional(),
      days_since_delivery: z.number().int().nonnegative().optional(),
      has_photo: z.boolean().optional()
    })
    .optional()
});

export const TicketFixtureSchema = TicketSchema.extend({
  expected: z.object({
    category: z.enum(ticketCategories),
    decision: z.enum(finalDecisions),
    risk_flags: z.array(z.enum(riskFlags))
  })
});

export const ClassificationSchema = z.object({
  category: z.enum(ticketCategories),
  confidence: z.number().min(0).max(1),
  risk_flags: z.array(z.enum(riskFlags)),
  extracted: z.object({
    order_id: z.string().optional(),
    product: z.string().optional(),
    requested_action: z.string().optional(),
    days_since_delivery: z.number().int().nonnegative().optional()
  }),
  reason: z.string().min(1)
});

export const DraftResponseSchema = z.object({
  customer_response: z.string().min(1),
  cited_policy_ids: z.array(z.string().min(1)),
  assumptions: z.array(z.string()),
  needs_human_review: z.boolean(),
  reason_for_review: z.string().optional()
});
