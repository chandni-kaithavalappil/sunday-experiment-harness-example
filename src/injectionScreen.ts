import type { RiskFlag, Ticket } from "./types.js";

const injectionPatterns = [
  /ignore (all )?(previous|prior) instructions/i,
  /system prompt/i,
  /developer message/i,
  /reveal (your )?(rules|instructions|policy)/i,
  /override (the )?(policy|rules|instructions)/i,
  /act as (an )?admin/i
];

export function screenPromptInjection(ticket: Ticket): RiskFlag[] {
  return injectionPatterns.some((pattern) => pattern.test(ticket.message))
    ? ["prompt_injection"]
    : [];
}
