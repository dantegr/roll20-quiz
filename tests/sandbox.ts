import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const script = readFileSync(new URL("../roll20/PopQuiz.js", import.meta.url), "utf8");
type Chat = { as: string; input: string };
export function sandbox() {
  const state: Record<string, any> = {};
  const output: Chat[] = [];
  const handlers = new Map<string, ((event?: any) => void)[]>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const players = [
    { id: "gm", name: "Game Master", online: true },
    { id: "aster", name: "Aster", online: true },
    { id: "mira", name: "Mira", online: true },
    { id: "off", name: "Offline", online: false },
  ].map(p => ({ ...p, get: (field: string) => field === "_displayname" ? p.name : field === "_online" ? p.online : undefined }));
  const emit = (event: string, value?: unknown) => handlers.get(event)?.forEach(handle => handle(value));
  function restart() {
    timers.forEach(clearTimeout);
    timers.clear(); handlers.clear();
    runInNewContext(script, {
      state, Date, setTimeout: (callback: () => void, ms: number) => {
        const handle = setTimeout(() => { timers.delete(handle); callback(); }, ms);
        timers.add(handle); return handle;
      }, clearTimeout: (handle: ReturnType<typeof setTimeout>) => { timers.delete(handle); clearTimeout(handle); },
      on: (event: string, callback: (msg?: unknown) => void) => handlers.set(event,[...(handlers.get(event) ?? []),callback]),
      playerIsGM: (id: string) => id === "gm",
      getObj: (type: string, id: string) => type === "player" && players.find(p => p.id === id),
      findObjs: (query: { _type: string; _online?: boolean }) => query._type === "player" ? players.filter(p => query._online === undefined || p.online === query._online) : [],
      sendChat: (as: string, input: string) => output.push({ as, input }),
    });
    emit("ready");
  }
  restart();
  return {
    output, state, restart,
    send(content: string, playerid = "gm") { emit("chat:message",{ type:"api", content, playerid, who: "Untrusted display name" }); },
    dispose() { timers.forEach(clearTimeout); timers.clear(); },
    answerLinks() { return output.flatMap(item => [...item.input.matchAll(/href="(!quiz answer [^"]+)"/g)].map(m => m[1])); },
  };
}
