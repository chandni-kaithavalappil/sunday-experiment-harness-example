import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Trace, TraceState, TriageResult } from "./types.js";

export function createTrace(ticketId: string, model: string): Trace {
  const startedAt = new Date().toISOString();
  return {
    run_id: `${ticketId}_${startedAt.replaceAll(":", "-")}`,
    ticket_id: ticketId,
    model,
    started_at: startedAt,
    states: []
  };
}

export async function recordState<T>(
  trace: Trace,
  state: Omit<TraceState, "duration_ms" | "output">,
  fn: () => Promise<T> | T
): Promise<T> {
  const start = Date.now();
  try {
    const output = await fn();
    trace.states.push({ ...state, output, duration_ms: Date.now() - start });
    return output;
  } catch (error) {
    trace.states.push({
      ...state,
      output: null,
      duration_ms: Date.now() - start,
      errors: [error instanceof Error ? error.message : String(error)]
    });
    throw error;
  }
}

export async function saveTrace(trace: Trace, result: TriageResult) {
  trace.completed_at = new Date().toISOString();
  trace.final_result = result;
  await mkdir(path.join(process.cwd(), "runs"), { recursive: true });
  const filePath = path.join(process.cwd(), "runs", `${trace.run_id}.json`);
  await writeFile(filePath, `${JSON.stringify(trace, null, 2)}\n`);
  return filePath;
}
