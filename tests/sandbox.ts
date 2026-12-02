import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const script = readFileSync(new URL("../roll20/PopQuiz.js", import.meta.url), "utf8");
type Chat = { as: string; input: string };
export function sandbox() {
  const state: Record<string, any> = {};
  const output: Chat[] = [];
  const handouts = new Map<string,{ id:string; data:Record<string,unknown>; get:(key:string) => unknown; set:(key:string | Record<string,unknown>,value?:unknown) => void }>();
  let nextHandout = 0;
  const handlers = new Map<string, ((event?: any) => void)[]>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const players = [
    { id: "gm", name: "Game Master", online: true },
    { id: "aster", name: "Aster", online: true },
    { id: "mira", name: "Mira", online: true },
    { id: "off", name: "Offline", online: false },
  ].map(p => ({ ...p, get: (field: string) => field === "_displayname" ? p.name : field === "_d20userid" ? "account-" + p.id : field === "_online" ? p.online : undefined }));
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
      getObj: (type: string, id: string) => type === "player" ? players.find(p => p.id === id) : handouts.get(id),
      createObj: (type: string, data: Record<string,unknown>) => {
        if (type !== "handout" || "notes" in data) throw new Error("Unsupported fixture object creation");
        const entry = {
          id: "handout-" + ++nextHandout, data: { ...data },
          get: (key:string): unknown => entry.data[key],
          set: (key:string | Record<string,unknown>, value?:unknown) => {
            if (typeof key === "string") entry.data[key] = value;
            else Object.assign(entry.data, key);
          },
        };
        handouts.set(entry.id,entry);
        return entry;
      },
      findObjs: (query: { _type: string; _online?: boolean; name?: string }) => query._type === "player" ? players.filter(p => query._online === undefined || p.online === query._online) : query._type === "handout" ? [...handouts.values()].filter(h => !query.name || h.data.name === query.name) : [],
      sendChat: (as: string, input: string) => output.push({ as, input }),
    });
    emit("ready");
  }
  restart();
  return {
    output, state, restart, handouts,
    notes() { return String(handouts.get(state.PopQuizV1.handoutId)?.data.notes ?? ""); },
    deleteHandout() {
      const entry = handouts.get(state.PopQuizV1.handoutId);
      if (entry) { handouts.delete(entry.id); emit("destroy:handout",entry); }
    },
    online(id:string, online:boolean) {
      const player = players.find(p => p.id === id);
      if (player) { player.online = online; emit("change:player:_online",player); }
    },
    send(content: string, playerid = "gm") { emit("chat:message",{ type:"api", content, playerid, who: "Untrusted display name" }); },
    dispose() { timers.forEach(clearTimeout); timers.clear(); },
    journalLinks() { return [...this.notes().matchAll(/href="`(!quiz answer [^"]+)"/g)].map(m => m[1]); },
    answerLinks() {
      const links = output.flatMap(item => [...item.input.matchAll(/href="(!quiz answer [^"]+)"/g)].map(m => m[1]));
      return links.length ? links : this.journalLinks();
    },
  };
}
