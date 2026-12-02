import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { sandbox } from "./sandbox";
import { demoQuizzes } from "../prisma/demo";

for (const showAvailable of [true,false]) test(`bridge reconnects, starts the quiz and ${showAvailable ? "opens the handout for players" : "reports manual Show to Players"}`, async ({ page }) => {
  const gm = sandbox();
  let queues = 0;
  let received = false;
  let completed = false;
  let privatelyConfirmed = false;
  await page.route("https://app.roll20.net/editor/**", route => route.fulfill({ contentType:"text/html; charset=utf-8", body:`<!doctype html><meta charset="utf-8">
    <div id="textchat"><div id="messages"></div><div id="textchat-input"><textarea></textarea><button type="submit">Send</button></div></div>
    <button aria-label="Journal" id="journal-tab">Journal</button>
    <ul id="journal" hidden><li data-itemid="handout-1"><button id="entry">PopQuiz — Live Quiz</button></li></ul>
    <section class="ui-dialog" data-handoutid="handout-1" hidden>
      <h2 class="ui-dialog-title">PopQuiz — Live Quiz</h2><button id="close-handout">Close handout</button>
      ${showAvailable ? '<button id="show">Show to Players</button>' : ''}
      <output id="show-count">0</output><div class="handout-notes"></div>
    </section>
    <output id="handout-notice"></output>
    <script>
      document.querySelector("#journal-tab").onclick = () => document.querySelector("#journal").hidden = false;
      document.querySelector("#entry").onclick = async () => {
        document.querySelector(".ui-dialog").hidden = false;
        document.querySelector(".handout-notes").innerHTML = await window.nativeNotes();
      };
      document.querySelector(".handout-notes").addEventListener("click", event => {
        const url = event.target.closest("a")?.getAttribute("href");
        if (url?.charCodeAt(0) === 96) {
          event.preventDefault();
          window.journalClick(url.slice(1));
        }
      });
      document.querySelector("#close-handout").onclick = () => document.querySelector(".ui-dialog").hidden = true;
      document.querySelector("#show")?.addEventListener("click", () => {
        const counter = document.querySelector("#show-count");
        counter.textContent = Number(counter.textContent) + 1;
      });
      let status = "Waiting";
      Object.defineProperty(window,"chrome",{value:{
        storage:{local:{get:async () => ({config:{enabled:true}}),set:async data => {
          if (data.status) status = data.status;
          if (data.handoutNotice) document.querySelector("#handout-notice").textContent = data.handoutNotice;
        }},onChanged:{addListener:()=>{}}},
        runtime:{sendMessage:message => window.backend(message)}
      }});
      document.querySelector("button").addEventListener("click",() => {
        const input = document.querySelector("textarea"), command = input.value;
        input.value = "";
        window.roll20(command).then(messages => {
          for (const text of messages) {
            const row = document.createElement("div");
            row.className = "message whisper";
            row.textContent = text;
            document.querySelector("#messages").append(row);
          }
        });
      });
      window.statusText = () => status;
    </script>` }));
  await page.exposeFunction("nativeNotes", () => gm.notes());
  await page.exposeFunction("journalClick", (command: string) => {
    gm.send(command,"aster");
    privatelyConfirmed = gm.output.at(-1)?.input.startsWith('/w "Aster" Your answer A') ?? false;
  });
  await page.exposeFunction("roll20", (command: string) => {
    gm.output.length = 0;
    gm.send(command);
    return gm.output.filter(line => line.input.startsWith("/w gm ")).map(line => line.input.slice(6));
  });
  await page.exposeFunction("backend", (message: {type:string;snapshot?:{phase:string}}) => {
    if (message.type === "queue") {
      queues++;
      if (queues === 1) return { ok:false,error:"Simulated network interruption" };
      return { ok:true,result:received ? [] : [{id:"bridge-test",expectedSessionId:null,payload:{action:"start",quizId:"bridge-quiz"}}] };
    }
    if (message.type === "quiz") return { ok:true,result:{...demoQuizzes[0],id:"bridge-quiz"} };
    if (message.type === "ack") received = true;
    if (message.type === "snapshot" && message.snapshot?.phase === "completed") completed = true;
    return { ok:true,result:null };
  });
  try {
    await page.goto("https://app.roll20.net/editor/?campaignid=42");
    await page.addScriptTag({ path:fileURLToPath(new URL("../apps/browser-extension/dist/content.js",import.meta.url)) });
    await expect.poll(() => page.evaluate(() => (window as any).statusText()), { timeout:8000 }).toContain("retrying");
    await expect.poll(() => received, { timeout:25000 }).toBe(true);
    await expect.poll(() => page.evaluate(() => (window as any).statusText()), { timeout:8000 }).toContain("Connected");
    await expect(page.getByRole("heading",{ name:"PopQuiz — Live Quiz" })).toBeVisible();
    await expect(page.locator("#handout-notice")).toContainText(showAvailable ? "Requested Show to Players" : "Roll20 Journal and click Show to Players");
    expect(gm.journalLinks()).toHaveLength(4);
    await page.getByRole("link",{ name:"A — d20", exact:true }).click();
    await expect.poll(() => privatelyConfirmed).toBe(true);
    gm.send("!quiz next");
    await page.getByRole("button",{ name:"Close handout" }).click();
    await page.getByRole("button",{ name:"PopQuiz — Live Quiz" }).click();
    await expect(page.locator(".handout-notes")).toContainText("Question 2 of 10");
    gm.send("!quiz stop");
    await expect.poll(() => completed, { timeout:18000 }).toBe(true);
    await expect(page.locator("#show-count")).toHaveText(showAvailable ? "1" : "0");
  } finally { gm.dispose(); }
});
