import { writeFileSync } from "node:fs";
import { z } from "zod";
import { quizSchema, publishedSchema, settingsSchema, snapshotSchema } from "../packages/schemas/index";
import { controlSchema, queuedControlSchema } from "../packages/protocol/index";
import { generationSchema } from "../apps/api/src/ai";
import { questionSchema } from "../packages/schemas/index";

const json = (schema: z.ZodType) => ({ "application/json": { schema: z.toJSONSchema(schema, { target: "openapi-3.0", unrepresentable: "any" }) } });
const basic = z.object({});
const responses = (status: number, output: z.ZodType) => ({
  [status]: { description: status === 204 ? "Success with no content" : "Successful response", ...(status !== 204 ? { content: json(output) } : {}) },
  default: { description: "Request failed", content: json(z.object({ error: z.string() })) },
});
const pathParams = (path: string) => [...path.matchAll(/\{(\w+)\}/g)].map(([,name]) => ({ name, in: "path", required: true, schema: { type: "string" } }));
const paths: Record<string, Record<string, unknown>> = {};
function endpoint(path: string, method: string, summary: string, options: {
  input?: z.ZodType; output?: z.ZodType; status?: number; auth?: "public" | "cookie" | "bridge";
} = {}) {
  const { input, output = basic, status = 200, auth = "cookie" } = options;
  paths[path] ??= {};
  paths[path][method] = {
    summary, security: auth === "public" ? [] : auth === "bridge" ? [{ integrationToken: [] }] : [{ session: [] }],
    parameters: [...pathParams(path), ...(auth === "bridge" ? [{ name: "X-Roll20-Campaign", in: "header", required: true, schema: { type: "string" } }] : [])],
    ...(input ? { requestBody: { required: true, content: json(input) } } : {}), responses: responses(status, output),
  };
}
const campaign = "/campaigns/{campaignId}";
const email = z.email();
endpoint("/health", "get", "Check API and database health", { auth: "public", output: z.object({ ok: z.boolean() }) });
endpoint("/bootstrap", "get", "Check if first-run setup is required", { auth: "public", output: z.object({ required: z.boolean() }) });
endpoint("/bootstrap", "post", "Create the first administrator", { auth: "public", status: 204, input: z.object({ email, password: z.string().min(14), setupToken: z.string() }) });
endpoint("/login", "post", "Start a dashboard session", { auth: "public", status: 204, input: z.object({ email, password: z.string() }) });
endpoint("/logout", "post", "End the dashboard session", { status: 204 });
endpoint("/password", "post", "Change the current account password", { status: 204, input: z.object({ password: z.string(), nextPassword: z.string().min(14) }) });
endpoint("/me", "get", "Read the current account and its campaigns");
endpoint("/campaigns", "post", "Create a campaign", { input: z.object({ name: z.string() }), status: 201 });
endpoint(campaign + "/members", "get", "List campaign members");
endpoint(campaign + "/members", "post", "Grant campaign access to a GM", { input: z.object({ email, initialPassword: z.string().min(14).optional() }), status: 204 });
endpoint(campaign + "/members/{id}", "delete", "Remove GM access", { status: 204 });
endpoint(campaign + "/overview", "get", "Read campaign dashboard metrics");
endpoint(campaign + "/quiz-list", "get", "List draft quizzes and their latest published versions");
endpoint(campaign + "/quizzes", "post", "Create a quiz draft", { input: quizSchema, status: 201 });
endpoint(campaign + "/quizzes/{id}", "put", "Update the quiz draft", { input: quizSchema });
endpoint(campaign + "/quizzes/{id}", "delete", "Archive a quiz", { status: 204 });
endpoint(campaign + "/quizzes/{id}/publish", "post", "Publish an immutable version", { status: 201 });
endpoint(campaign + "/versions/{id}/commands", "get", "Generate Roll20 import commands", { output: z.array(z.string()) });
endpoint(campaign + "/sessions", "get", "List recent sessions", { output: z.array(snapshotSchema) });
endpoint(campaign + "/sessions/import", "post", "Import a completed session", { input: z.object({ text: z.string() }), status: 204 });
endpoint(campaign + "/players", "get", "List known Roll20 players");
endpoint(campaign + "/settings", "get", "Read default quiz rules", { output: settingsSchema });
endpoint(campaign + "/settings", "put", "Update default quiz rules", { input: settingsSchema, status: 204 });
endpoint(campaign + "/integration", "get", "Read bridge status and token metadata");
endpoint(campaign + "/integration", "post", "Issue an integration token", { input: z.object({ roll20Id: z.string() }), output: z.object({ token: z.string() }), status: 201 });
endpoint(campaign + "/integration/tokens/{id}", "delete", "Revoke a token", { status: 204 });
endpoint(campaign + "/controls", "post", "Queue a Roll20 GM command", { input: controlSchema, status: 202 });
endpoint(campaign + "/generate", "post", "Generate validated questions", { input: generationSchema, output: z.object({ questions: z.array(questionSchema) }) });
endpoint("/bridge/queue", "post", "Report presence and retrieve the oldest pending GM command", { auth: "bridge",
  input: z.object({ sessionId: z.string().nullable() }), output: z.array(queuedControlSchema) });
endpoint("/bridge/quizzes/{id}", "get", "Retrieve a campaign's published quiz", { auth: "bridge", output: publishedSchema });
endpoint("/bridge/ack/{id}", "post", "Acknowledge command processing", { auth: "bridge", input: z.object({ status: z.enum(["ok","error"]) }), status: 204 });
endpoint("/bridge/snapshot", "post", "Synchronize authoritative Roll20 session state", { auth: "bridge", input: snapshotSchema, status: 204 });

writeFileSync(new URL("./openapi.json", import.meta.url), JSON.stringify({
  openapi: "3.0.3", info: { title: "PopQuiz for Roll20 API", version: "1.0.0" },
  servers: [{ url: "/api" }], paths,
  components: { securitySchemes: {
    session: { type: "apiKey", in: "cookie", name: "popquiz_session" },
    integrationToken: { type: "http", scheme: "bearer" },
  } },
}, null, 2) + "\n");
