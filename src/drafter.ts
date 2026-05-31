import type { ModelClient } from "./model.js";
import type { DraftResponse, PolicyContext, Ticket } from "./types.js";
import { DraftResponseSchema } from "./schemas.js";
import { draftPrompt } from "./prompts.js";

export async function draftResponse(
  model: ModelClient,
  ticket: Ticket,
  policies: PolicyContext[]
): Promise<DraftResponse> {
  const prompt = draftPrompt(ticket, policies);
  const first = await tryDraft(model, prompt);
  if (first) {
    return first;
  }

  const retryPrompt = `${prompt}\n\nYour previous answer failed schema validation. Return only valid JSON matching the exact shape.`;
  const second = await tryDraft(model, retryPrompt);
  if (second) {
    return second;
  }

  return {
    customer_response: "",
    cited_policy_ids: [],
    assumptions: [],
    needs_human_review: true,
    reason_for_review: "Draft failed schema validation twice."
  };
}

async function tryDraft(model: ModelClient, prompt: string) {
  try {
    const raw = await model.generateJson(prompt, "draft");
    return DraftResponseSchema.parse(raw);
  } catch (error) {
    if (isProviderFailure(error)) {
      throw error;
    }
    return null;
  }
}

function isProviderFailure(error: unknown) {
  if (!(error instanceof Error)) return false;
  return /429|quota|rate limit|resource_exhausted|api key|connection error/i.test(error.message);
}
