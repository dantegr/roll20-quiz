import { z } from "zod";
import { decodeResults, importCommands, queuedControlSchema } from "../../../packages/protocol/index";
import { identifier, publishedSchema, snapshotSchema } from "../../../packages/schemas/index";
import { extension, type Config } from "./types";
import { activateHandout, manualShow } from "./handout";
import { Roll20Chat, roll20Campaign } from "./adapter";

const queueSchema = z.array(queuedControlSchema);
const chat = new Roll20Chat();
const cycleDelay = 7000;
let config: Config | undefined;
let timer: ReturnType<typeof setTimeout>;
let failures = 0, epoch = 0, running = false, initial = true;
let lastSequence = 0;
let handoutNotice = "";
const synced = new Set<string>();
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
async function api(message: unknown) {
  const response = await extension.runtime.sendMessage(message);
  if (!response?.ok) throw new Error(response?.error ?? "Bridge worker unavailable");
  return response.result;
}

function exchange<T>(send: (nonce: string) => Promise<void>, parse: (message: string, nonce: string) => T | undefined, timeout = 10000) {
  const nonce = crypto.randomUUID();
  return new Promise<T>((resolve, reject) => {
    const observe = chat.observe(message => {
      try {
        const value = parse(message, nonce);
        if (value !== undefined) { cleanup(); resolve(value); }
      } catch (error) { cleanup(); reject(error); }
    });
    const deadline = setTimeout(() => {
      cleanup();
      reject(new Error("No response from the PopQuiz Mod. Confirm GM access and open Roll20 chat, or use manual transfer."));
    }, timeout);
    function cleanup() { clearTimeout(deadline); observe(); }
    void send(nonce).catch(error => { cleanup(); reject(error); });
  });
}
async function snapshot(id?: string) {
  const chunks = new Map<number, string>();
  let high = 0;
  return exchange(async nonce => chat.send("!quiz bridge " + nonce + (id ? " " + id : "")), (message, nonce) => {
    if (message === "POPQUIZ1 EMPTY " + nonce) return null;
    const match = message.match(/^POPQUIZ1 RESULT ([\w-]+) (\d{1,3}) (\d{1,3}) [a-f0-9]{8} [%\w.~*-]{1,1400}/);
    if (!match || match[1] !== nonce) return;
    if (high && high !== Number(match[3])) throw new Error("Inconsistent result transfer");
    high = Number(match[3]);
    chunks.set(Number(match[2]), match[0]);
    if (high === chunks.size) return snapshotSchema.parse(decodeResults([...chunks.values()].join("\n")));
  }, 18000);
}
async function syncHistory() {
  const history = await exchange(async nonce => chat.send("!quiz bridge " + nonce + " history"), (message, nonce) => {
    const prefix = "POPQUIZ1 HISTORY " + nonce;
    if (!message.startsWith(prefix)) return;
    const ids = message.slice(prefix.length).trim();
    return ids ? z.array(identifier).max(10).parse(ids.split(",")) : [];
  });
  for (const id of history) if (!synced.has(id)) {
    const final = await snapshot(id);
    if (final?.phase === "completed" && final.id === id) {
      await api({ type: "snapshot", snapshot: final });
      if (synced.size >= 100) synced.clear();
      synced.add(id);
    }
  }
}
async function nativeHandout(show: boolean, automatic = false) {
  const info = await exchange(async nonce => chat.send("!quiz bridge " + nonce + " handout"), (message, nonce) => {
    const match = message.match(/^POPQUIZ1 HANDOUT ([\w-]+) ([\w-]+) (handout|hybrid|chat)$/);
    if (match?.[1] === nonce) return { id: identifier.parse(match[2]), mode: match[3] };
  });
  if (automatic && info.mode === "chat") return;
  if (info.id === "none" || info.mode === "chat") throw new Error(manualShow);
  await activateHandout(info.id, show);
  handoutNotice = show ? "Requested Show to Players. Confirm in Roll20 if prompted." : "Opened the quiz handout.";
  await extension.storage.local.set({ handoutNotice });
}
async function sendControl(id: string, action: string, guard = "-", quizId?: string) {
  return exchange(async () => chat.send("!quiz control " + id + " " + action + " " + guard + (quizId ? " " + quizId : "")), message => {
    if (message === "POPQUIZ1 ACK " + id + " ok") return "ok";
    if (message === "POPQUIZ1 ACK " + id + " error") return "error";
  });
}
async function cycle(generation: number) {
  if (running || !config?.enabled || !roll20Campaign(location.href)) return;
  running = true;
  try {
    const probe = await exchange(async nonce => chat.send("!quiz bridge " + nonce + " probe"), (message, nonce) => {
      const match = message.match(/^POPQUIZ1 PROBE ([\w-]+) ([\w-]+) (\d+) (open|paused|closed|revealed|completed|empty)$/);
      if (match?.[1] !== nonce) return;
      return { id: match[2], sequence: Number(match[3]), phase: match[4] };
    });
    if (generation !== epoch) return;
    const queue = queueSchema.parse(await api({ type: "queue", sessionId: ["empty","completed"].includes(probe.phase) ? null : probe.id }));
    const current = probe.phase !== "empty" && (initial || probe.sequence !== lastSequence) ? await snapshot() : null;
    if (current) {
      await api({ type: "snapshot", snapshot: current });
      lastSequence = current.sequence;
      if (current.phase === "completed") synced.add(current.id);
    }
    if (initial || (current?.phase === "completed") || (probe.phase === "empty" && probe.sequence !== lastSequence)) await syncHistory();
    if (probe.phase === "empty") lastSequence = probe.sequence;
    initial = false;
    for (const command of queue) {
      if (generation !== epoch) return;
      const { action, quizId } = command.payload;
      if (action === "start" && quizId) {
        const quiz = publishedSchema.parse(await api({ type: "quiz", id: quizId }));
        await exchange(async nonce => {
          for (const part of importCommands(quiz, nonce)) {
            if (generation !== epoch) throw new Error("Bridge settings changed");
            chat.send(part);
            await wait(140);
          }
        }, (message, nonce) => message.startsWith("POPQUIZ1 IMPORTED " + nonce) ? true : undefined, 65000);
      }
      if (action === "handout-open" || action === "handout-show") {
        try {
          await nativeHandout(action === "handout-show");
          await api({ type: "ack", id: command.id, status: "ok" });
        } catch {
          handoutNotice = manualShow;
          await extension.storage.local.set({ handoutNotice });
          await api({ type: "ack", id: command.id, status: "error" });
        }
        continue;
      }
      const ack = await sendControl(command.id, action, command.expectedSessionId ?? "-", quizId);
      await api({ type: "ack", id: command.id, status: ack });
      if (ack === "ok" && action === "start") {
        try { await nativeHandout(true,true); }
        catch {
          handoutNotice = manualShow;
          await extension.storage.local.set({ handoutNotice });
        }
      }
    }
    failures = 0;
    if (generation === epoch) await extension.storage.local.set({ status: "Connected · Roll20 chat synchronized" });
  } catch (error) {
    if (generation === epoch) {
      failures++;
      await extension.storage.local.set({ status: (error as Error).message + " · retrying" });
    }
  } finally {
    running = false;
    if (config?.enabled) timer = setTimeout(() => void cycle(epoch), Math.min(60000, cycleDelay * 2 ** Math.min(failures, 4)));
  }
}
async function configure() {
  clearTimeout(timer);
  epoch++;
  config = (await extension.storage.local.get("config")).config as Config | undefined;
  initial = true;
  failures = 0;
  synced.clear();
  if (config?.enabled && !running) void cycle(epoch);
}
extension.storage.onChanged.addListener(changes => { if (changes.config) void configure(); });
void configure();

extension.runtime.onMessage?.addListener((message, caller, respond) => {
  const actions = ["handout-open","handout-show","handout-setup","handout-refresh"];
  if (caller.id !== extension.runtime.id || !message || !actions.includes(message.handoutAction)) return false;
  if (!config?.enabled || running) {
    respond({ error: running ? "The bridge is busy. Try again in a moment." : "Enable synchronization first." });
    return false;
  }
  running = true;
  void (async () => {
    try {
      const action = message.handoutAction;
      if (action === "handout-open" || action === "handout-show") await nativeHandout(action === "handout-show");
      else {
        const ack = await sendControl(crypto.randomUUID(), action);
        if (ack !== "ok") throw new Error("Roll20 did not update the handout. Use !quiz handout repair as GM.");
        handoutNotice = action === "handout-refresh"
          ? "Updated the handout. Reopen it from the Journal if the view is out of date."
          : "Created or repaired PopQuiz — Live Quiz in the Journal.";
        await extension.storage.local.set({ handoutNotice });
      }
      respond({ notice: handoutNotice });
    } catch (error) {
      respond({ error: (error as Error).message });
    } finally {
      running = false;
      clearTimeout(timer);
      if (config?.enabled) timer = setTimeout(() => void cycle(epoch), cycleDelay);
    }
  })();
  return true;
});
