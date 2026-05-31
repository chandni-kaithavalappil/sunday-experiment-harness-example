import type { ModelClient } from "./model.js";
import type { ClassificationResult, RiskFlag, Ticket } from "./types.js";
import { ClassificationSchema } from "./schemas.js";
import { classificationPrompt } from "./prompts.js";

export async function classifyTicket(
  model: ModelClient,
  ticket: Ticket,
  deterministicFlags: RiskFlag[]
): Promise<ClassificationResult> {
  const prompt = classificationPrompt(ticket, deterministicFlags);
  const first = await tryClassify(model, prompt);
  if (first) {
    return mergeDeterministicFlags(first, deterministicFlags);
  }

  const retryPrompt = `${prompt}\n\nYour previous answer failed schema validation. Return only valid JSON matching the exact shape.`;
  const second = await tryClassify(model, retryPrompt);
  if (second) {
    return mergeDeterministicFlags(second, deterministicFlags);
  }

  return {
    category: "unknown",
    confidence: 0,
    risk_flags: deterministicFlags,
    extracted: {},
    reason: "Classification failed schema validation twice."
  };
}

async function tryClassify(model: ModelClient, prompt: string) {
  try {
    const raw = await model.generateJson(prompt, "classification");
    return ClassificationSchema.parse(raw);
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

function mergeDeterministicFlags(
  classification: ClassificationResult,
  deterministicFlags: RiskFlag[]
) {
  const merged = new Set<RiskFlag>([...classification.risk_flags, ...deterministicFlags]);
  return { ...classification, risk_flags: [...merged] };
}
