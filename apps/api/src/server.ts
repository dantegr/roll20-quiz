import { timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import express, { type Request, type Response } from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import { Server } from "socket.io";
import { Prisma, type User } from "@prisma/client";
import OpenAPI from "swagger-ui-dist";
import { z } from "zod";
import { db } from "./db";
import { checkPassword, hash, passwordHash, readToken, readUser, signIn, signOut, token } from "./auth";
import { generateQuiz, generationSchema } from "./ai";
import { saveSnapshot } from "./results";
import { controlSchema, decodeResults, importCommands } from "../../../packages/protocol/index";
import { defaults, identifier, letters, quizSchema, settingsSchema, snapshotSchema } from "../../../packages/schemas/index";

const app = express();
const server = createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1_000_000 });
const origin = process.env.APP_ORIGIN || "http://localhost:5173";
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY));
app.disable("x-powered-by");
app.use(helmet({ strictTransportSecurity: process.env.COOKIE_SECURE !== "false" ? undefined : false }));
const api = express.Router();
app.use("/api", api);
api.use(cookieParser(), express.json({ limit: "2mb" }));
api.use(rateLimit({ windowMs: 60000, limit: 300, standardHeaders: "draft-8", legacyHeaders: false }));
const authLimit = rateLimit({ windowMs: 900000, limit: 15, standardHeaders: "draft-8", legacyHeaders: false });
const writes = new Set(["POST", "PUT", "DELETE", "PATCH"]);
api.use((req, res, next) => {
  if (writes.has(req.method) && !req.path.startsWith("/bridge/") &&
      (req.get("origin") !== origin || !req.is("application/json"))) {
    res.status(403).json({ error: "Request origin or content type denied" }); return;
  }
  next();
});
const fail = (status: number, message: string): never => { throw Object.assign(new Error(message), { status }); };
const ident = (id: unknown) => identifier.parse(id);
const user = (res: Response): User => res.locals.user;
const campaign = (res: Response): string => res.locals.campaign;
const audit = (campaignId: string, actor: string, action: string) => db.audit.create({ data: { campaignId, actor, action } });

api.get("/health", async (_req, res) => {
  await db.$queryRaw`SELECT 1`;
  res.json({ ok: true });
});
api.get("/openapi.json", (_req, res) => res.json(JSON.parse(readFileSync(new URL("../../../docs/openapi.json", import.meta.url), "utf8"))));
api.use("/docs/assets", express.static(OpenAPI.absolutePath()));
api.get("/docs", (_req, res) => res.type("html").send('<!doctype html><meta charset="utf-8"><title>PopQuiz API</title><link rel="stylesheet" href="/api/docs/assets/swagger-ui.css"><div id="swagger-ui"></div><script src="/api/docs/assets/swagger-ui-bundle.js"></script><script src="/api/docs-init.js"></script>'));
api.get("/docs-init.js", (_req, res) => res.type("js").send('SwaggerUIBundle({url:"/api/openapi.json",dom_id:"#swagger-ui"});'));
api.get("/bootstrap", async (_req, res) => res.json({ required: !(await db.user.count()) }));
api.post("/bootstrap", authLimit, async (req, res) => {
  const input = z.strictObject({
    email: z.email().max(254), password: z.string().min(14).max(256), setupToken: z.string().max(256),
  }).parse(req.body);
  const expected = process.env.SETUP_TOKEN;
  if (!expected || expected.length < 24 || !checkHash(input.setupToken, expected)) fail(403, "Invalid setup token");
  const password = await passwordHash(input.password);
  const created = await db.$transaction(async tx => {
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(194421)`;
    if (await tx.user.count()) fail(409, "Initial setup is already complete");
    const account = await tx.user.create({ data: { email: input.email.toLowerCase(), password, role: "ADMIN" } });
    await tx.campaign.create({ data: { name: "My Campaign", memberships: { create: { userId: account.id } } } });
    return account;
  });
  await signIn(created.id, res);
  res.sendStatus(204);
});
function checkHash(input: string, expected: string) {
  return timingSafeEqual(Buffer.from(hash(input)), Buffer.from(hash(expected)));
}

api.post("/login", authLimit, async (req, res) => {
  const input = z.strictObject({ email: z.email().max(254), password: z.string().max(256) }).parse(req.body);
  const account = await db.user.findUnique({ where: { email: input.email.toLowerCase() } });
  if (!await checkPassword(input.password, account?.password) || !account) return fail(401, "Invalid email or password");
  await signIn(account.id, res); res.sendStatus(204);
});
api.post("/logout", async (req, res) => { await signOut(req, res); res.sendStatus(204); });

async function bridgeIdentity(req: Request) {
  const integration = await readToken(req.get("authorization")?.match(/^Bearer ([\w-]+)$/)?.[1]);
  if (!integration || integration.roll20Id !== req.get("x-roll20-campaign")) return fail(401, "Integration token or campaign invalid");
  return integration;
}
async function queued(integrationId: string) {
  await db.integrationCommand.updateMany({ where: { integrationId, status: "queued", createdAt: { lt: new Date(Date.now() - 300000) } }, data: { status: "expired" } });
  return db.integrationCommand.findMany({ where: { integrationId, status: "queued" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 1 });
}
api.post("/bridge/queue", async (req, res) => {
  const integration = await bridgeIdentity(req);
  const { sessionId } = z.strictObject({ sessionId: identifier.nullable() }).parse(req.body);
  await db.integration.update({ where: { id: integration.id }, data: { lastSeen: new Date(), activeSessionId: sessionId } });
  const commands = await queued(integration.id);
  res.json(commands.map(({ id, payload, expectedSessionId }) => ({ id, payload, expectedSessionId })));
});
api.get("/bridge/quizzes/:id", async (req, res) => {
  const integration = await bridgeIdentity(req);
  const version = await db.quizVersion.findFirst({ where: { id: ident(req.params.id), quiz: { campaignId: integration.campaignId, archived: false } } });
  if (!version) return fail(404, "Published quiz unavailable");
  res.json({ ...quizSchema.parse(version.data), id: version.id });
});
api.post("/bridge/ack/:id", async (req, res) => {
  const integration = await bridgeIdentity(req);
  const { status } = z.strictObject({ status: z.enum(["ok", "error"]) }).parse(req.body);
  await db.integrationCommand.updateMany({ where: { id: ident(req.params.id), integrationId: integration.id, status: "queued" }, data: { status } });
  io.to(integration.campaignId).emit("change");
  res.sendStatus(204);
});
api.post("/bridge/snapshot", async (req, res) => {
  const integration = await bridgeIdentity(req);
  await saveSnapshot(integration.campaignId, snapshotSchema.parse(req.body));
  io.to(integration.campaignId).emit("change");
  res.sendStatus(204);
});
api.use(async (req, res, next) => {
  const account = await readUser(req);
  if (!account) return fail(401, "Sign in to continue");
  res.locals.user = account; next();
});
api.get("/me", async (_req, res) => {
  const account = user(res);
  const campaigns = await db.campaign.findMany({ where: account.role === "ADMIN" ? {} : { memberships: { some: { userId: account.id } } }, orderBy: { name: "asc" } });
  res.json({ email: account.email, role: account.role, campaigns, ai: Boolean(process.env.OPENAI_API_KEY) });
});
api.post("/campaigns", async (req, res) => {
  if (user(res).role !== "ADMIN") return fail(403, "Administrator access required");
  const { name } = z.strictObject({ name: z.string().trim().min(1).max(100) }).parse(req.body);
  res.status(201).json(await db.campaign.create({ data: { name, memberships: { create: { userId: user(res).id } } } }));
});
async function canAccess(account: User, id: string) {
  return Boolean(await db.campaign.findFirst({ where: {
    id, ...(account.role === "ADMIN" ? {} : { memberships: { some: { userId: account.id } } }),
  }, select: { id: true } }));
}
const scoped = express.Router();
api.use("/campaigns/:campaignId", async (req, res, next) => {
  const id = ident(req.params.campaignId);
  if (!await canAccess(user(res), id)) return fail(404, "Campaign unavailable");
  res.locals.campaign = id; next();
}, scoped);
scoped.get("/members", async (_req, res) => {
  if (user(res).role !== "ADMIN") return fail(403, "Administrator access required");
  res.json(await db.membership.findMany({ where: { campaignId: campaign(res) },
    select: { user: { select: { id: true, email: true, role: true } } } }));
});
scoped.post("/members", async (req, res) => {
  if (user(res).role !== "ADMIN") return fail(403, "Administrator access required");
  const input = z.strictObject({ email: z.email().max(254), initialPassword: z.string().min(14).max(256).optional() }).parse(req.body);
  const email = input.email.toLowerCase(), campaignId = campaign(res);
  await db.$transaction(async tx => {
    let member = await tx.user.findUnique({ where: { email } });
    if (!member) {
      if (!input.initialPassword) return fail(400, "Provide an initial password for a new GM");
      member = await tx.user.create({ data: { email, password: await passwordHash(input.initialPassword), role: "GM" } });
    }
    await tx.membership.upsert({ where: { userId_campaignId: { userId: member.id, campaignId } },
      create: { userId: member.id, campaignId }, update: {} });
  });
  await audit(campaignId, user(res).email, "Added campaign member · " + email);
  res.sendStatus(204);
});
scoped.delete("/members/:id", async (req, res) => {
  if (user(res).role !== "ADMIN") return fail(403, "Administrator access required");
  await db.membership.deleteMany({ where: { campaignId: campaign(res), userId: ident(req.params.id), user: { role: "GM" } } });
  await audit(campaign(res), user(res).email, "Removed campaign member");
  res.sendStatus(204);
});
api.post("/password", authLimit, async (req, res) => {
  const account = user(res);
  const data = z.strictObject({ password: z.string().max(256), nextPassword: z.string().min(14).max(256) }).parse(req.body);
  if (!await checkPassword(data.password, account.password)) return fail(403, "Current password is incorrect");
  const password = await passwordHash(data.nextPassword);
  await db.$transaction([
    db.user.update({ where: { id: account.id }, data: { password } }),
    db.login.deleteMany({ where: { userId: account.id } }),
  ]);
  await signIn(account.id, res);
  res.sendStatus(204);
});
scoped.get("/quiz-list", async (_req, res) => res.json(await db.quiz.findMany({
  where: { campaignId: campaign(res), archived: false }, orderBy: { updatedAt: "desc" },
  include: { versions: { orderBy: [{ publishedAt: "desc" }, { id: "desc" }], take: 1, select: { id: true, publishedAt: true } } },
})));
scoped.post("/quizzes", async (req, res) => {
  const draft = quizSchema.parse(req.body);
  const row = await db.quiz.create({ data: { campaignId: campaign(res), draft } });
  await audit(campaign(res), user(res).email, "Created quiz · " + draft.title);
  res.status(201).json(row);
});
async function getQuiz(req: Request, res: Response) {
  const quiz = await db.quiz.findFirst({ where: { id: ident(req.params.id), campaignId: campaign(res), archived: false } });
  if (!quiz) return fail(404, "Quiz unavailable");
  return quiz;
}
scoped.put("/quizzes/:id", async (req, res) => {
  const quiz = await getQuiz(req, res);
  const draft = quizSchema.parse(req.body);
  res.json(await db.quiz.update({ where: { id: quiz.id }, data: { draft } }));
});
scoped.delete("/quizzes/:id", async (req, res) => {
  const quiz = await getQuiz(req, res);
  await db.quiz.update({ where: { id: quiz.id }, data: { archived: true } });
  await audit(campaign(res), user(res).email, "Archived quiz · " + quizSchema.parse(quiz.draft).title);
  res.sendStatus(204);
});
scoped.post("/quizzes/:id/publish", async (req, res) => {
  const quiz = await getQuiz(req, res);
  const data = quizSchema.parse(quiz.draft);
  if (!data.questions.length) return fail(400, "Add at least one question before publishing");
  const version = await db.quizVersion.create({ data: {
    quizId: quiz.id, data, questions: { create: data.questions.map((q, position) => ({
      key: q.id, position, data: q,
      options: { create: q.options.map((text, index) => ({ text, letter: letters[index], correct: q.correct === letters[index] })) },
    })) },
  } });
  await audit(campaign(res), user(res).email, "Published quiz · " + data.title);
  res.status(201).json(version);
});
scoped.get("/versions/:id/commands", async (req, res) => {
  const version = await db.quizVersion.findFirst({ where: { id: ident(req.params.id), quiz: { campaignId: campaign(res), archived: false } } });
  if (!version) return fail(404, "Published version unavailable");
  res.json(importCommands({ ...quizSchema.parse(version.data), id: version.id }, crypto.randomUUID()));
});
scoped.get("/sessions", async (_req, res) => {
  const sessions = await db.quizSession.findMany({
    where: { campaignId: campaign(res) }, orderBy: { startedAt: "desc" }, take: 100,
  });
  res.json(sessions.map(s => { const { answers: _answers, ...summary } = snapshotSchema.parse(s.snapshot); return summary; }));
});
scoped.post("/sessions/import", async (req, res) => {
  const { text } = z.strictObject({ text: z.string().min(1).max(1500000) }).parse(req.body);
  let result: unknown;
  try { result = text.trim().startsWith("{") ? JSON.parse(text) : decodeResults(text); }
  catch { return fail(400, "Could not decode the result transfer. Copy every chunk from one export."); }
  const snapshot = snapshotSchema.parse(result);
  if (snapshot.phase !== "completed") return fail(400, "Only completed sessions can be imported");
  await saveSnapshot(campaign(res), snapshot);
  await audit(campaign(res), user(res).email, "Imported results · " + snapshot.title);
  io.to(campaign(res)).emit("change");
  res.sendStatus(204);
});
scoped.get("/overview", async (_req, res) => {
  const id = campaign(res);
  const [quizzes, players, sessions, events, counts, integration] = await Promise.all([
    db.quiz.findMany({ where: { campaignId: id, archived: false }, select: { draft: true } }),
    db.player.count({ where: { campaignId: id } }),
    db.quizSession.groupBy({ by: ["phase"], where: { campaignId: id, phase: "completed" }, _count: true }),
    db.audit.findMany({ where: { campaignId: id }, orderBy: { createdAt: "desc" }, take: 10 }),
    db.$queryRaw<Array<{ correct: number; attempted: number }>>`SELECT
      COALESCE(SUM(("data"->>'correct')::integer),0)::float AS correct,
      COALESCE(SUM(("data"->>'correct')::integer + ("data"->>'incorrect')::integer),0)::float AS attempted
      FROM "SessionScore" JOIN "QuizSession" ON "QuizSession"."id" = "SessionScore"."sessionId" WHERE "campaignId" = ${id}`,
    db.integration.findUnique({ where: { campaignId: id }, select: { activeSessionId: true, lastSeen: true } }),
  ]);
  res.json({
    quizzes: quizzes.length, questions: quizzes.reduce((n, q) => n + quizSchema.parse(q.draft).questions.length, 0), players,
    completed: sessions.find(s => s.phase === "completed")?._count ?? 0,
    active: integration?.activeSessionId && integration.lastSeen && Date.now() - integration.lastSeen.getTime() < 90000 ? 1 : 0,
    accuracy: counts[0].attempted ? (counts[0].correct / counts[0].attempted) * 100 : 0, events,
  });
});
scoped.get("/players", async (_req, res) => res.json(await db.player.findMany({ where: { campaignId: campaign(res) }, orderBy: { name: "asc" } })));
scoped.get("/settings", async (_req, res) => res.json((await db.setting.findUnique({ where: { campaignId: campaign(res) } }))?.data ?? defaults));
scoped.put("/settings", async (req, res) => {
  const data = settingsSchema.parse(req.body), campaignId = campaign(res);
  await db.setting.upsert({ where: { campaignId }, update: { data }, create: { data, campaignId } });
  res.sendStatus(204);
});
scoped.get("/integration", async (_req, res) => res.json(await db.integration.findUnique({
  where: { campaignId: campaign(res) }, include: {
    tokens: { select: { id: true, createdAt: true, revokedAt: true }, orderBy: { createdAt: "desc" } },
    commands: { orderBy: { createdAt: "desc" }, take: 10 },
  },
})));
scoped.post("/integration", async (req, res) => {
  const { roll20Id } = z.strictObject({ roll20Id: z.string().regex(/^\d{1,20}$/) }).parse(req.body);
  const campaignId = campaign(res), value = token();
  await db.$transaction(async tx => {
    const integration = await tx.integration.upsert({ where: { campaignId }, create: { campaignId, roll20Id }, update: {}, select: { id: true, roll20Id: true } });
    if (integration.roll20Id !== roll20Id) return fail(409, "This campaign is already associated with a different Roll20 game");
    await tx.integrationToken.create({ data: { integrationId: integration.id, hash: hash(value) } });
  });
  await audit(campaignId, user(res).email, "Issued integration token");
  res.status(201).json({ token: value });
});
scoped.delete("/integration/tokens/:id", async (req, res) => {
  await db.integrationToken.updateMany({ where: { id: ident(req.params.id), integration: { campaignId: campaign(res) }, revokedAt: null }, data: { revokedAt: new Date() } });
  await audit(campaign(res), user(res).email, "Revoked integration token");
  res.sendStatus(204);
});
scoped.post("/controls", async (req, res) => {
  const payload = controlSchema.parse(req.body);
  const integration = await db.integration.findUnique({ where: { campaignId: campaign(res) } });
  if (!integration?.lastSeen || Date.now() - integration.lastSeen.getTime() > 90000) return fail(409, "Roll20 bridge is offline. Use the GM controls in Roll20.");
  if (payload.quizId && !await db.quizVersion.findFirst({ where: { id: payload.quizId, quiz: { campaignId: campaign(res), archived: false } } })) return fail(404, "Published quiz unavailable");
  const requiresSession = ["pause", "resume", "next", "reveal", "skip", "stop"].includes(payload.action);
  if (requiresSession && !integration.activeSessionId) return fail(409, "Roll20 has no synchronized active session");
  const row = await db.integrationCommand.create({ data: {
    integrationId: integration.id, payload, expectedSessionId: requiresSession ? integration.activeSessionId : null,
  } });
  await audit(campaign(res), user(res).email, "Queued Roll20 control · " + payload.action);
  res.status(202).json({ id: row.id });
});
scoped.post("/generate", rateLimit({ windowMs: 60000, limit: 6 }), async (req, res) => {
  if (!process.env.OPENAI_API_KEY) return fail(503, "Configure OPENAI_API_KEY on the server to enable generation");
  const input = generationSchema.parse(req.body);
  const job = await db.generationJob.create({ data: { campaignId: campaign(res), topic: input.topic, status: "running" } });
  try {
    const questions = await generateQuiz(input);
    await db.generationJob.update({ where: { id: job.id }, data: { status: "completed" } });
    res.json({ questions });
  } catch {
    await db.generationJob.update({ where: { id: job.id }, data: { status: "failed" } });
    return fail(502, "Quiz generation failed or returned invalid data. Try again with a smaller request.");
  }
});
io.use(async (socket, next) => {
  try {
    if (socket.handshake.headers.origin !== origin) return next(new Error("Origin denied"));
    const request = socket.request as Request;
    cookieParser()(request, {} as Response, () => undefined);
    const account = await readUser(request);
    const id = identifier.safeParse(socket.handshake.auth.campaignId);
    if (!account || !id.success || !await canAccess(account, id.data)) return next(new Error("Access denied"));
    socket.data.campaignId = id.data; next();
  } catch { next(new Error("Access unavailable")); }
});
io.on("connection", socket => {
  void socket.join(socket.data.campaignId);
  const expiration = setTimeout(() => socket.disconnect(true), 60 * 60 * 1000);
  socket.on("disconnect", () => clearTimeout(expiration));
});
app.use((_req, res) => { res.status(404).json({ error: "Endpoint unavailable" }); });
app.use((error: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
  if (error instanceof z.ZodError) {
    res.status(400).json({ error: "Validation failed", issues: error.issues.map(i => ({ path: i.path.join("."), message: i.message })) }); return;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    res.status(409).json({ error: "This value already exists" }); return;
  }
  const status = (error as { status?: number }).status;
  if (status && status >= 400 && status < 500) {
    res.status(status).json({ error: error instanceof SyntaxError ? "Malformed JSON" : (error as Error).message }); return;
  }
  if (status && status < 600) { res.status(status).json({ error: (error as Error).message }); return; }
  console.error(JSON.stringify({ level: "error", type: error instanceof Error ? error.name : "Unknown" }));
  res.status(500).json({ error: "The server could not complete the request" });
});
server.listen(Number(process.env.PORT ?? 3000), process.env.BIND_HOST ?? "127.0.0.1");
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => { io.close(() => { void db.$disconnect(); }); });
}
