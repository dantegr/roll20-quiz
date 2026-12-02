import { z } from "zod";
import { identifier, snapshotSchema } from "../../../packages/schemas/index";
import { roll20Campaign } from "./adapter";
import { extension, serverOrigin, type Config } from "./types";

const messageSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("queue"), sessionId: identifier.nullable() }),
  z.strictObject({ type: z.literal("quiz"), id: identifier }),
  z.strictObject({ type: z.literal("ack"), id: identifier, status: z.enum(["ok","error"]) }),
  z.strictObject({ type: z.literal("snapshot"), snapshot: snapshotSchema }),
]);
extension.runtime.onMessage.addListener((message, caller, respond) => {
  const campaign = caller.url ? roll20Campaign(caller.url) : null;
  if (!campaign || caller.id !== extension.runtime.id || caller.frameId !== 0) return false;
  void (async () => {
    const input = messageSchema.parse(message);
    const settings = await extension.storage.local.get("config");
    const config = settings.config as Config | undefined;
    if (!config?.enabled || !/^[\w-]{43}$/.test(config.token)) throw new Error("Configure the bridge first");
    let path: string, data: unknown;
    switch (input.type) {
      case "queue": path = "queue"; data = { sessionId: input.sessionId }; break;
      case "quiz": path = "quizzes/" + input.id; break;
      case "ack": path = "ack/" + input.id; data = { status: input.status }; break;
      case "snapshot": path = "snapshot"; data = input.snapshot; break;
    }
    const response = await fetch(serverOrigin(config.server) + "/api/bridge/" + path, {
      method: data ? "POST" : "GET",
      credentials: "omit", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12000),
      headers: { Authorization: "Bearer " + config.token, "X-Roll20-Campaign": campaign,
        ...(data ? { "Content-Type": "application/json" } : {}) },
      body: data ? JSON.stringify(data) : undefined,
    });
    if (!response.ok) throw new Error(response.status === 401 ? "Token revoked or Roll20 game ID does not match" : "PopQuiz server returned " + response.status);
    respond({ ok: true, result: response.status === 204 ? null : await response.json() });
  })().catch(error => respond({ ok: false, error: (error as Error).message }));
  return true;
});
