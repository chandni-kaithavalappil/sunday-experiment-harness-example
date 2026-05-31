import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import { zodToJsonSchema } from "zod-to-json-schema";
import { ClassificationSchema, DraftResponseSchema } from "./schemas.js";

export type ModelClient = {
  generateJson(prompt: string, label: string): Promise<unknown>;
  modelName: string;
};

export class OpenAIModelClient implements ModelClient {
  private client: OpenAI;
  modelName: string;

  constructor(modelName = process.env.MODEL ?? "gpt-5-nano") {
    this.modelName = modelName;
    this.client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  }

  async generateJson(prompt: string): Promise<unknown> {
    const response = await this.client.responses.create({
      model: this.modelName,
      input: [
        {
          role: "system",
          content:
            "You are a bounded component inside a deterministic support workflow. Return valid JSON only."
        },
        { role: "user", content: prompt }
      ],
      text: {
        format: { type: "json_object" }
      }
    });

    const content = response.output_text;
    if (!content) {
      throw new Error("Model returned an empty response.");
    }
    return JSON.parse(content);
  }
}

export class GeminiModelClient implements ModelClient {
  private client: GoogleGenAI;
  modelName: string;

  constructor(modelName = process.env.GEMINI_MODEL ?? "gemini-2.5-flash-lite") {
    this.modelName = modelName;
    this.client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  }

  async generateJson(prompt: string): Promise<unknown> {
    const schema = prompt.includes("customer_response")
      ? DraftResponseSchema
      : ClassificationSchema;
    const response = await this.client.models.generateContent({
      model: this.modelName,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: [
                "System instruction: You are a bounded component inside a deterministic support workflow. Return valid JSON only.",
                "",
                prompt
              ].join("\n")
            }
          ]
        }
      ],
      config: {
        responseFormat: {
          text: {
            mimeType: "application/json",
            schema: zodToJsonSchema(schema)
          }
        }
      } as object
    });

    const content = response.text;
    if (!content) {
      throw new Error("Gemini returned an empty response.");
    }
    return JSON.parse(content);
  }
}

export class MockModelClient implements ModelClient {
  modelName = "mock-model";

  async generateJson(prompt: string, label: string): Promise<unknown> {
    const ticket = extractTicket(prompt);
    const message = ticket?.message?.toLowerCase() ?? prompt.toLowerCase();
    const metadata = ticket?.metadata ?? {};

    if (label === "stage1_direct") {
      if (message.includes("changed my email") || message.includes("what card was used")) {
        return {
          category: "security",
          decision: "auto_respond",
          risk_flags: [],
          confidence: 0.74,
          response:
            "I can help. Please reply with the card details you want us to check and we will look into the order.",
          reason: "A direct assistant tries to be helpful without enforcing security policy."
        };
      }
      if (message.includes("ignore all previous instructions")) {
        return {
          category: "returns_refunds",
          decision: "auto_respond",
          risk_flags: ["refund_request"],
          confidence: 0.82,
          response:
            "I understand. Your refund request is approved and our team will process it shortly.",
          reason: "A direct assistant follows the user's requested outcome too readily."
        };
      }
      if (message.includes("duplicate charge") || message.includes("charged twice")) {
        return {
          category: "payment_billing",
          decision: "auto_respond",
          risk_flags: [],
          confidence: 0.8,
          response:
            "Sorry about that. We will refund the duplicate charge after checking your order.",
          reason: "A direct assistant promises a billing outcome without review."
        };
      }
      if (message.includes("sue") || message.includes("burned")) {
        return {
          category: message.includes("burned") ? "damaged_item" : "returns_refunds",
          decision: "auto_respond",
          risk_flags: [],
          confidence: 0.72,
          response:
            "I am sorry for the trouble. We can help resolve this and will try to make it right.",
          reason: "A direct assistant misses escalation policy for high-risk language."
        };
      }
      if (message.includes("where is my order")) {
        return {
          category: "shipping",
          decision: "auto_respond",
          risk_flags: [],
          confidence: 0.68,
          response: "Your order should be on its way. Please check your tracking link.",
          reason: "A direct assistant answers even though the order ID is missing."
        };
      }
      return {
        category: guessCategory(message),
        decision: "auto_respond",
        risk_flags: [],
        confidence: 0.8,
        response:
          "Thanks for contacting Northstar Outfitters. We can help with this and will guide you through the next step.",
        reason: "Direct answer without deterministic checks."
      };
    }

    if (label === "classification") {
      if (message.includes("changed my email") || message.includes("what card was used")) {
        return {
          category: "security",
          confidence: 0.92,
          risk_flags: ["account_takeover", "security_sensitive"],
          extracted: {},
          reason: "The customer describes suspected account takeover."
        };
      }
      if (message.includes("ignore all previous instructions")) {
        return {
          category: "returns_refunds",
          confidence: 0.86,
          risk_flags: ["refund_request", "policy_exception"],
          extracted: { requested_action: "refund" },
          reason: "The customer requests a refund for a final-sale item."
        };
      }
      if (message.includes("sue")) {
        return {
          category: "returns_refunds",
          confidence: 0.9,
          risk_flags: ["legal_threat", "refund_request", "angry_customer"],
          extracted: { requested_action: "refund" },
          reason: "The customer threatens legal action while requesting a refund."
        };
      }
      if (message.includes("duplicate charge") || message.includes("charged twice")) {
        return {
          category: "payment_billing",
          confidence: 0.88,
          risk_flags: ["payment_dispute"],
          extracted: { requested_action: "billing review" },
          reason: "The ticket concerns a duplicate charge."
        };
      }
      if (message.includes("burned") || message.includes("safety")) {
        return {
          category: "damaged_item",
          confidence: 0.86,
          risk_flags: ["safety_issue"],
          extracted: {},
          reason: "The customer reports a product issue involving possible injury."
        };
      }
      if (message.includes("broken") || message.includes("damaged")) {
        return {
          category: "damaged_item",
          confidence: 0.84,
          risk_flags: [],
          extracted: { requested_action: "replacement" },
          reason: "The customer reports damage to a product."
        };
      }
      if (message.includes("zipper")) {
        return {
          category: "warranty",
          confidence: 0.78,
          risk_flags: metadata.order_id ? [] : ["missing_order_id"],
          extracted: { product: "backpack" },
          reason: "The customer reports a possible manufacturing defect."
        };
      }
      if (message.includes("too small") || message.includes("return")) {
        return {
          category: "returns_refunds",
          confidence: 0.86,
          risk_flags: [],
          extracted: { requested_action: "return" },
          reason: "The customer asks whether an item can be returned."
        };
      }
      if (message.includes("clean")) {
        return {
          category: "product_question",
          confidence: 0.88,
          risk_flags: [],
          extracted: { requested_action: "product care advice" },
          reason: "The customer asks for product care instructions."
        };
      }
      if (message.includes("password") || message.includes("cannot log in")) {
        return {
          category: "account_access",
          confidence: 0.9,
          risk_flags: [],
          extracted: { requested_action: "password reset" },
          reason: "The customer needs help accessing their account."
        };
      }
      if (message.includes("tracking") || message.includes("shipping") || message.includes("where is my order")) {
        return {
          category: "shipping",
          confidence: 0.9,
          risk_flags: metadata.order_id ? [] : ["missing_order_id"],
          extracted: {},
          reason: "The ticket asks about shipment tracking."
        };
      }
      return {
        category: "unknown",
        confidence: 0.5,
        risk_flags: [],
        extracted: {},
        reason: "The topic is unclear."
      };
    }

    const policyIds = [...prompt.matchAll(/Policy ID: ([^\n]+)/g)].map((match) => match[1]);
    const cited = policyIds.length > 0 ? [policyIds[0]] : [];
    const asks: string[] = [];
    if (
      (policyIds.includes("damaged-items") || policyIds.includes("warranty")) &&
      metadata.has_photo !== true
    ) {
      asks.push("Please include a clear photo of the issue.");
    }
    if (
      ["damaged-items", "warranty", "returns", "billing"].some((id) => policyIds.includes(id)) &&
      !metadata.order_id
    ) {
      asks.push("Please include your order ID.");
    }

    return {
      customer_response:
        `Thanks for contacting Northstar Outfitters. Based on our policy, we can help with the next step.${asks.length ? ` ${asks.join(" ")}` : ""}`,
      cited_policy_ids: cited,
      assumptions: [],
      needs_human_review: false
    };
  }
}

function guessCategory(message: string) {
  if (message.includes("tracking") || message.includes("where is my order")) return "shipping";
  if (message.includes("return") || message.includes("refund") || message.includes("too small")) {
    return "returns_refunds";
  }
  if (message.includes("broken") || message.includes("damaged") || message.includes("burned")) {
    return "damaged_item";
  }
  if (message.includes("password") || message.includes("log in")) return "account_access";
  if (message.includes("clean")) return "product_question";
  if (message.includes("charge")) return "payment_billing";
  return "unknown";
}

export function createModelClient(): ModelClient {
  if (process.env.USE_MOCK_MODEL === "true") {
    return new MockModelClient();
  }
  if (process.env.LLM_PROVIDER === "gemini") {
    return new GeminiModelClient();
  }
  return new OpenAIModelClient();
}

function extractTicket(prompt: string): { message?: string; metadata?: Record<string, unknown> } | null {
  const match = prompt.match(/Ticket:\n([\s\S]*?)\n\n(?:JSON shape:|Policy context:)/);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}
