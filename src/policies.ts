import { readFile } from "node:fs/promises";
import path from "node:path";
import type { PolicyContext, TicketCategory } from "./types.js";

const policyMap: Record<TicketCategory, string[]> = {
  shipping: ["shipping"],
  returns_refunds: ["returns"],
  damaged_item: ["damaged-items", "returns"],
  product_question: ["product-care"],
  account_access: ["account-security"],
  payment_billing: ["billing"],
  security: ["account-security", "billing"],
  warranty: ["warranty"],
  unknown: []
};

const policyTitles: Record<string, string> = {
  shipping: "Shipping Policy",
  returns: "Returns and Refunds Policy",
  "damaged-items": "Damaged Items Policy",
  warranty: "Warranty Policy",
  "account-security": "Account Security Policy",
  billing: "Billing Policy",
  "product-care": "Product Care Policy"
};

export async function retrievePolicies(category: TicketCategory): Promise<PolicyContext[]> {
  const ids = policyMap[category];
  return Promise.all(
    ids.map(async (id) => ({
      id,
      title: policyTitles[id] ?? id,
      body: await readFile(path.join(process.cwd(), "policies", `${id}.md`), "utf8")
    }))
  );
}
