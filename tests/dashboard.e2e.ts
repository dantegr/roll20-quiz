import { test, expect } from "@playwright/test";
import { io } from "socket.io-client";
import { demoQuizzes } from "../prisma/demo";
import { sandbox } from "./sandbox";
import { decodeResults } from "../packages/protocol/index";
import { snapshotSchema } from "../packages/schemas/index";

const url = process.env.E2E_BASE_URL;
const setupToken = process.env.E2E_SETUP_TOKEN;
const email = process.env.E2E_ADMIN_EMAIL ?? "playwright-admin@example.test";
const password = process.env.E2E_ADMIN_PASSWORD ?? "Playwright isolated account 84#!";
const headers = { origin: url ?? "" };
test.skip(!url || (!setupToken && !process.env.E2E_ADMIN_PASSWORD), "Set E2E_BASE_URL and E2E_SETUP_TOKEN or E2E_ADMIN_PASSWORD on a test deployment.");

test("dashboard authoring, manual Roll20 transfer, and historical results", async ({ page }) => {
  await page.goto("/");
  const bootstrap = await page.request.get("/api/bootstrap");
  const { required } = await bootstrap.json();
  if (required) {
    await expect(page.getByRole("heading", { name: "Set up PopQuiz" })).toBeVisible();
    await page.getByLabel("Server setup token").fill(setupToken!);
  }
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: required ? "Create administrator" : "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Overview", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "New quiz", exact: true }).click();
  await page.getByLabel("Quiz title").fill("Playwright: Aster's trial");
  await page.getByLabel("Description").fill("A quiz created by the end-to-end test.");
  await page.getByRole("button", { name: "Add question", exact: true }).click();
  await page.getByLabel("Question text").fill("Which sigil opens the door?");
  for (const [letter,option] of Object.entries({A:"Moon",B:"Star",C:"Sun",D:"Key"})) {
    await page.getByLabel("Answer " + letter, { exact: true }).fill(option);
  }
  await page.getByRole("button", { name: "Roll20 preview", exact: true }).click();
  await expect(page.getByText("A · Moon", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Draft saved");
  await page.getByRole("button", { name: "Save and publish", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Quiz published");
  await page.getByRole("button", { name: "Back to quizzes" }).click();
  const row = page.locator("section").filter({ has: page.getByRole("heading", { name:"Playwright: Aster's trial", exact:true }) }).first();
  await row.getByRole("button", { name: "Roll20 import" }).click();
  const commands = await page.getByRole("textbox", { name: "Roll20 import commands" }).inputValue();
  const game = sandbox();
  try {
    commands.split("\n").forEach(line => game.send(line));
    game.send("!quiz list");
    const start = game.output.at(-1)!.input.match(/href="(!quiz start [^"]+)"/)![1];
    game.send(start);
    game.send(game.answerLinks()[0], "aster");
    game.send("!quiz stop");
    game.output.length = 0;
    game.send("!quiz export");
    await page.getByRole("button", { name:"Close", exact:true }).click();
    await page.getByRole("navigation").getByRole("button", { name:"Session History" }).click();
    await page.getByLabel("Result transfer").fill(game.output.map(c => c.input).join("\n"));
    await page.getByRole("button", { name:"Import results" }).click();
    await expect(page.getByRole("status")).toContainText("Results imported");
    await page.locator(".list-row").filter({ hasText:"Playwright: Aster's trial" }).first().getByRole("button", { name:"View results" }).click();
    await expect(page.getByRole("row").filter({ hasText:"Aster" })).toContainText("1,000");
  } finally { game.dispose(); }
  await page.getByRole("button", { name: "Sign out", exact:true }).filter({ visible:true }).click();
  await expect(page.getByRole("heading", { name: "Sign in", exact:true })).toBeVisible();
});

test("API authentication, campaign restrictions, immutable versions, and bridge synchronization", async ({ request, playwright }) => {
  expect((await request.get("/api/me")).status()).toBe(401);
  expect((await request.post("/api/login", { data:{email,password} })).status()).toBe(403);
  expect((await request.post("/api/login", { headers, data:{email,password:"incorrect"} })).status()).toBe(401);
  const login = await request.post("/api/login", { headers, data:{email,password} });
  expect(login.status()).toBe(204);
  const created = await request.post("/api/campaigns", { headers, data:{ name:"Isolated bridge " + crypto.randomUUID() } });
  expect(created.status()).toBe(201);
  const { id } = await created.json();
  const path = "/api/campaigns/" + id;
  const { id: other } = await (await request.post("/api/campaigns", { headers, data:{ name: "ACL check" } })).json();
  const gmEmail = crypto.randomUUID() + "@example.test";
  expect((await request.post(path + "/members",{ headers, data:{email:gmEmail,initialPassword:password} })).status()).toBe(204);
  const gm = await playwright.request.newContext({ baseURL: url, extraHTTPHeaders: headers });
  try {
    expect((await gm.post("/api/login", { data:{email:gmEmail,password} })).status()).toBe(204);
    expect((await gm.get(path + "/overview")).status()).toBe(200);
    expect((await gm.get("/api/campaigns/" + other + "/overview")).status()).toBe(404);
    expect((await gm.post("/api/campaigns",{ data:{name:"forbidden"} })).status()).toBe(403);
  } finally { await gm.dispose(); }
  const draft = { ...demoQuizzes[0], questions: demoQuizzes[0].questions.slice(0,1) };
  expect((await request.post(path + "/quizzes", { headers, data:{title:"broken"} })).status()).toBe(400);
  const quiz = await request.post(path + "/quizzes", { headers, data:draft });
  expect(quiz.status()).toBe(201);
  const quizId = (await quiz.json()).id;
  const publish = await request.post(path + "/quizzes/" + quizId + "/publish", { headers, data:{} });
  expect(publish.status()).toBe(201);
  const version = (await publish.json()).id;
  expect((await request.put(path + "/quizzes/" + quizId, { headers, data:{...draft,title:"Changed draft"} })).status()).toBe(200);

  const roll20Id = String(Date.now());
  const issue = await request.post(path + "/integration", { headers, data:{roll20Id} });
  expect(issue.status()).toBe(201);
  const { token } = await issue.json();
  const bridge = { authorization:"Bearer " + token, "x-roll20-campaign":roll20Id };
  expect((await request.get("/api/bridge/quizzes/" + version,{headers:{...bridge,"x-roll20-campaign":"0"}})).status()).toBe(401);
  const downloaded = await request.get("/api/bridge/quizzes/" + version,{headers:bridge});
  expect((await downloaded.json()).title).toBe(draft.title);
  await expect(await request.post("/api/bridge/queue",{headers:bridge,data:{sessionId:null}})).toBeOK();
  const control = await request.post(path + "/controls",{headers,data:{action:"start",quizId:version}});
  expect(control.status()).toBe(202);
  const command = (await control.json()).id;
  const queue = await request.post("/api/bridge/queue",{headers:bridge,data:{sessionId:null}});
  expect((await queue.json())[0].id).toBe(command);
  expect((await request.post("/api/bridge/ack/" + command,{headers:bridge,data:{status:"ok"}})).status()).toBe(204);
  const game = sandbox();
  const cookie = (await request.storageState()).cookies.map(c => c.name + "=" + c.value).join("; ");
  const socket = io(url!, { transports:["websocket"], auth:{campaignId:id}, extraHeaders:{Cookie:cookie,Origin:url!} });
  try {
    await new Promise<void>((resolve,reject) => {
      socket.once("connect",resolve);
      socket.once("connect_error",reject);
      setTimeout(() => reject(new Error("Socket.IO connection timed out")),5000).unref();
    });
    const commands = await (await request.get(path + "/versions/" + version + "/commands")).json() as string[];
    commands.forEach(line => game.send(line));
    game.send("!quiz start " + version);
    game.send(game.answerLinks()[0],"aster");
    game.send("!quiz stop");
    game.output.length = 0;
    game.send("!quiz export");
    const snapshot = snapshotSchema.parse(decodeResults(game.output.map(chat => chat.input).join("\n")));
    const event = new Promise<void>((resolve,reject) => {
      socket.once("change",resolve);
      setTimeout(() => reject(new Error("No campaign update received")),5000).unref();
    });
    expect((await request.post("/api/bridge/snapshot",{headers:bridge,data:snapshot})).status()).toBe(204);
    await event;
    expect((await request.post("/api/bridge/snapshot",{headers:bridge,data:snapshot})).status()).toBe(204);
    const sessions = await (await request.get(path + "/sessions")).json();
    expect(sessions).toHaveLength(1);
    expect(sessions[0].scores[0].points).toBe(1000);
  } finally { socket.disconnect(); game.dispose(); }
  const integration = await (await request.get(path + "/integration")).json();
  expect(integration.tokens[0].hash).toBeUndefined();
  expect((await request.delete(path + "/integration/tokens/" + integration.tokens[0].id,{headers,data:{}})).status()).toBe(204);
  expect((await request.post("/api/bridge/queue",{headers:bridge,data:{sessionId:null}})).status()).toBe(401);
});
