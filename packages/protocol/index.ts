import { z } from "zod";
import { identifier } from "../schemas/index";

export const protocolVersion = 1;
export const actions = ["start", "pause", "resume", "next", "reveal", "skip", "stop", "reset", "status", "scores", "handout-setup", "handout-refresh", "handout-open", "handout-show", "mode-handout", "mode-hybrid", "mode-chat"] as const;
export const controlSchema = z.strictObject({ action: z.enum(actions), quizId: identifier.optional() })
  .refine(c => c.action === "start" ? Boolean(c.quizId) : !c.quizId);
export type Control = z.infer<typeof controlSchema>;
export const queuedControlSchema = z.strictObject({
  id: identifier, payload: controlSchema, expectedSessionId: identifier.nullable(),
});
export const chunkSize = 1400;

export function checksum(value: string) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function importCommands(quiz: unknown, transfer: string) {
  identifier.parse(transfer);
  const payload = encodeURIComponent(JSON.stringify(quiz)).replace(/[!'()*_~]/g, c => "%" + c.charCodeAt(0).toString(16));
  const parts = payload.match(new RegExp(".{1," + chunkSize + "}", "g"))!;
  if (parts.length > 300) throw new Error("Quiz exceeds Roll20 transfer size");
  return [
    ...parts.map((part, i) => `!quiz import 1 ${transfer} ${i + 1} ${parts.length} ${checksum(payload)} ${part}`),
    `!quiz import commit ${transfer}`,
  ];
}

export function decodeResults(input: string): unknown {
  const transfers = new Map<string, { total: number; hash: string; parts: Map<number, string> }>();
  for (const match of input.matchAll(/POPQUIZ1 RESULT ([\w-]{1,80}) (\d{1,3}) (\d{1,3}) ([a-f0-9]{8}) ([%\w.~*-]{1,1400})/g)) {
    const [, id, indexText, totalText, hash, part] = match;
    const total = Number(totalText), index = Number(indexText);
    const group = transfers.get(id) ?? { total, hash, parts: new Map<number, string>() };
    if (group.total !== total || group.hash !== hash || index < 1 || index > total || total > 999
        || (group.parts.has(index) && group.parts.get(index) !== part)) throw new Error("Invalid result chunks");
    group.parts.set(index, part);
    transfers.set(id, group);
  }
  if (transfers.size !== 1) throw new Error("Paste one complete result transfer");
  const group = [...transfers.values()][0];
  if (group.parts.size !== group.total) throw new Error("Incomplete result transfer");
  const payload = Array.from({ length: group.total }, (_, i) => group.parts.get(i + 1)).join("");
  if (checksum(payload) !== group.hash) throw new Error("Result checksum mismatch");
  return JSON.parse(decodeURIComponent(payload));
}
