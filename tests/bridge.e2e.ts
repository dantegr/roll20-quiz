import { expect, test } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { sandbox } from "./sandbox";
import { demoQuizzes } from "../prisma/demo";

test("bridge reconnects after a network interruption using the Roll20 chat adapter", async ({ page }) => {
  const gm = sandbox();
  let queues = 0;
  let received = false;
  let completed = false;
  await page.route("https://app.roll20.net/editor/**", route => route.fulfill({ contentType:"text/html", body:`<!doctype html>
    <div id="textchat"><div id="messages"></div><div id="textchat-input"><textarea></textarea><button type="submit">Send</button></div></div>
    <script>
      let status = "Waiting";
      Object.defineProperty(window,"chrome",{value:{
        storage:{local:{get:async () => ({config:{enabled:true}}),set:async data => {status = data.status}},onChanged:{addListener:()=>{}}},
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
    gm.send("!quiz stop");
    await expect.poll(() => completed, { timeout:18000 }).toBe(true);
  } finally { gm.dispose(); }
});
