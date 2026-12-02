import { useState, type FormEvent } from "react";
import Papa from "papaparse";
import { z } from "zod";
import { Activity, BookOpen, CircleHelp, Clock3, Gamepad2, Radio, Sparkles, Target, Trophy, Users } from "lucide-react";
import { Button } from "./components/button";
import { Field, levels } from "./editor";
import { download } from "./client";
import type { Snapshot } from "../../../packages/schemas/index";
import type { Control } from "../../../packages/protocol/index";

export type Overview = {
  quizzes: number; questions: number; players: number; completed: number; active: number; accuracy: number;
  events: { id: string; actor: string; action: string; createdAt: string }[];
};
export type Player = { id: string; roll20Id: string; name: string };
export type Integration = {
  roll20Id: string; lastSeen: string | null; activeSessionId: string | null;
  tokens: { id: string; createdAt: string; revokedAt: string | null }[];
  commands: { id: string; status: string; payload: Control }[];
};
export const initialGeneration = { topic: "", instructions: "", count: 10, difficulty: "Medium" as typeof levels[number], language: "English", audience: "", seconds: 30, points: 1000, reference: "" };
export type Generation = typeof initialGeneration;
export const formatDate = (str: string | number) => new Date(str).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function OverviewPage({ data, create, navigate }: { data: Overview; create: () => void; navigate: (p: string) => void }) {
  const tiles = [
    { name: "Total quizzes", value: data.quizzes, icon: BookOpen, color: "violet" },
    { name: "Total questions", value: data.questions, icon: CircleHelp, color: "blue" },
    { name: "Total players", value: data.players, icon: Users, color: "mint" },
    { name: "Completed sessions", value: data.completed, icon: Trophy, color: "gold" },
    { name: "Active sessions", value: data.active, icon: Radio, color: "pink" },
    { name: "Average accuracy", value: data.accuracy.toFixed(1) + "%", icon: Target, color: "purple" },
  ];
  return <div className="stack dashboard">
    <section className="hero"><DecorativeDice/><div className="hero-copy"><div className="eyebrow"><Gamepad2 size={16}/> GM COMMAND CENTER</div>
      <h2>Bring your table<br/>into the <em>quiz.</em></h2>
      <p>Build a quiz, launch it in Roll20, and see who knows the campaign best.</p>
      <div className="actions"><Button onClick={create}>Create a quiz</Button><Button variant="secondary" onClick={() => navigate("Live Sessions")}>View live sessions</Button></div>
    </div></section>
    <div className="between"><h2>Campaign at a glance</h2></div>
    <div className="metrics">{tiles.map(({name,value,icon: Icon,color}) => <section key={name} className="panel metric"><div className={`tile-icon ${color}`}><Icon size={18}/></div><div><span className="metric-name">{name}</span><strong>{value}</strong></div></section>)}</div>
    <div className="dashboard-bottom">
      <section className="panel stack"><div className="section-title"><Activity size={18}/><h2>Recent activity</h2></div>
        {data.events.length ? <ul className="activity-list">{data.events.map(event => <li key={event.id}><span className="activity-dot"/><div><strong>{event.action}</strong><small>{event.actor} · {formatDate(event.createdAt)}</small></div></li>)}</ul> : <p className="muted">Activity will appear when you create, publish, and run quizzes.</p>}
      </section>
      <section className="panel stack"><div className="section-title"><Sparkles size={18}/><h2>Quick actions</h2></div>
        <Button variant="secondary" onClick={() => navigate("AI Quiz Generator")}>Generate questions</Button>
        <Button variant="secondary" onClick={() => navigate("Roll20 Integration")}>Connect Roll20</Button>
        <Button variant="secondary" onClick={() => navigate("Session History")}>Import results</Button>
      </section>
    </div>
  </div>;
}
function DecorativeDice() {
  return <div className="dice-art" aria-hidden="true"><div className="orbit o1"/><div className="orbit o2"/><div className="orbit o3"/>
    <div className="die"><div className="die-core">?</div></div><span className="star s1">✦</span><span className="star s2">✧</span><span className="star s3">✦</span><span className="star s4">✧</span>
  </div>;
}

export function GeneratePage({ enabled, data, update, submit, busy, report }: { enabled: boolean; data: Generation; update: (value: Generation) => void; submit: () => void; busy: boolean; report: (error: string) => void }) {
  const patch = <K extends keyof Generation,>(key: K, value: Generation[K]) => update({ ...data, [key]: value });
  return <form className="panel stack" onSubmit={e => { e.preventDefault(); submit(); }}>
    {!enabled && <p className="notice">Set OPENAI_API_KEY on the server to enable AI generation.</p>}
    <div className="form-grid">
      <Field label="Topic"><input required value={data.topic} maxLength={200} onChange={e => patch("topic", e.target.value)} placeholder="e.g. Forgotten Realms lore"/></Field>
      <Field label="Number of questions"><input type="number" min={1} max={20} value={data.count} onChange={e => patch("count", Number(e.target.value))}/></Field>
      <Field label="Difficulty"><select value={data.difficulty} onChange={e => patch("difficulty", e.target.value as Generation["difficulty"])}>{levels.map(l => <option key={l}>{l}</option>)}</select></Field>
      <Field label="Language"><input required maxLength={50} value={data.language} onChange={e => patch("language", e.target.value)}/></Field>
      <Field label="Target audience"><input maxLength={200} value={data.audience} onChange={e => patch("audience", e.target.value)}/></Field>
      <Field label="Time per question"><input type="number" min={5} max={600} value={data.seconds} onChange={e => patch("seconds", Number(e.target.value))}/></Field>
      <Field label="Points per question"><input type="number" min={1} max={10000} value={data.points} onChange={e => patch("points", Number(e.target.value))}/></Field>
      <div className="wide"><Field label="Additional instructions"><textarea maxLength={4000} value={data.instructions} onChange={e => patch("instructions", e.target.value)}/></Field></div>
      <div className="wide"><Field label="Reference material"><textarea maxLength={60000} rows={5} value={data.reference} onChange={e => patch("reference", e.target.value)}/></Field></div>
      <Field label="Upload campaign lore (.txt or .md)"><input type="file" accept=".txt,.md,text/plain,text/markdown" onChange={async e => {
        const file = e.target.files?.[0]; if (!file) return;
        try {
          if (!/\.(txt|md)$/i.test(file.name) || file.size > 200000) throw new Error("Choose a text or Markdown file under 200 KB");
          const text = await file.text();
          if (text.includes("\0") || text.includes("\uFFFD") || text.length + data.reference.length + 2 > 60000) throw new Error("Reference must be UTF-8 text and under 60,000 characters");
          patch("reference", [data.reference, text].filter(Boolean).join("\n\n"));
        } catch (error) { report((error as Error).message); }
      }}/></Field>
    </div>
    <p className="muted">Reference material is sent to OpenAI when you generate. Review the questions before publishing.</p>
    <Button type="submit" disabled={!enabled || busy}><Sparkles size={16}/>{busy ? "Generating…" : "Generate draft"}</Button>
  </form>;
}

export function ScoreTable({ scores }: { scores: Snapshot["scores"] }) {
  return <div className="table-scroll"><table><thead><tr>{["Rank","Player","Team","Points","Correct","Incorrect","Unanswered","Accuracy","Avg. response","Best streak"].map(h => <th key={h}>{h}</th>)}</tr></thead>
    <tbody>{scores.map((s,i) => <tr key={s.id}><td>{i+1}</td><td>{s.name}</td><td>{s.team || "—"}</td><td className="gold-text">{s.points.toLocaleString()}</td><td>{s.correct}</td><td>{s.incorrect}</td><td>{s.unanswered}</td><td>{s.accuracy.toFixed(1)}%</td><td>{(s.averageMs / 1000).toFixed(2)}s</td><td>{s.longest}</td></tr>)}</tbody>
  </table>{!scores.length && <p className="muted">No player scores yet.</p>}</div>;
}
export function TeamTable({ scores }: { scores: Snapshot["scores"] }) {
  const teams = new Map<string, number>();
  for (const s of scores) if (s.team) teams.set(s.team, (teams.get(s.team) ?? 0) + s.points);
  if (!teams.size) return null;
  return <section className="panel stack"><h2>Team ranking</h2><ol className="rank-list">{[...teams].sort((a,b) => b[1]-a[1]).map(([name,points]) => <li key={name}>{name} · {points.toLocaleString()} points</li>)}</ol></section>;
}
export function aggregate(sessions: Snapshot[]) {
  const result = new Map<string, Snapshot["scores"][number]>();
  for (const session of [...sessions].reverse()) for (const score of session.scores) {
    const row = result.get(score.id);
    if (!row) { result.set(score.id, { ...score }); continue; }
    const before = row.correct + row.incorrect, now = score.correct + score.incorrect;
    row.name = score.name; row.team = score.team; row.points += score.points;
    row.correct += score.correct; row.incorrect += score.incorrect; row.unanswered += score.unanswered;
    row.longest = Math.max(row.longest, score.longest);
    row.averageMs = before + now ? Math.round((row.averageMs * before + score.averageMs * now) / (before + now)) : 0;
    row.accuracy = before + now ? row.correct / (before + now) * 100 : 0;
  }
  return [...result.values()].sort((a,b) => b.points-a.points || b.correct-a.correct || a.averageMs-b.averageMs || a.id.localeCompare(b.id));
}
export function History({ sessions, importResult, busy }: { sessions: Snapshot[]; importResult: (value: string) => void; busy: boolean }) {
  const [text, setText] = useState("");
  const [selected, setSelected] = useState<string>();
  const current = sessions.find(s => s.id === selected);
  return <div className="stack">
    <section className="panel stack"><h2>Import Roll20 results</h2><p className="muted">Run <code>!quiz export</code> as a GM and paste all result lines below.</p>
      <Field label="Result transfer"><textarea rows={4} value={text} onChange={e => setText(e.target.value)} maxLength={1500000}/></Field>
      <Button disabled={!text.trim() || busy} onClick={() => importResult(text)}>Import results</Button></section>
    <section className="panel stack"><h2>Completed sessions</h2>{sessions.length ? sessions.map(s => <div className="between list-row" key={s.id}><div><strong>{s.title}</strong><small>{formatDate(s.endedAt)} · {s.scores.length} players</small></div><Button variant="secondary" onClick={() => setSelected(s.id)}>View results</Button></div>) : <p className="muted">Complete or import a session to see results here.</p>}</section>
    {current && <><section className="panel stack"><div className="between"><h2>{current.title}</h2><div className="actions">
      <Button variant="secondary" onClick={() => download("results.json",JSON.stringify(current,null,2))}>Export JSON</Button>
      <Button variant="secondary" onClick={() => download("results.csv", Papa.unparse(current.scores, { escapeFormulae: true }), "text/csv")}>Export CSV</Button>
    </div></div><ScoreTable scores={current.scores}/></section><TeamTable scores={current.scores}/></>}
  </div>;
}
export function Live({ session, integration, clock, quizzes, control, busy }: {
  session: Snapshot | undefined; integration: Integration | null; clock: number;
  quizzes: { id: string; title: string }[]; control: (command: Control) => void; busy: boolean;
}) {
  const [quizId, setQuizId] = useState("");
  const connected = !!integration?.lastSeen && clock - new Date(integration.lastSeen).getTime() < 90000;
  const seconds = session?.phase === "paused" ? Math.ceil(session.remaining/1000) : session?.phase === "open" ? Math.max(0, Math.ceil((session.deadline-clock)/1000)) : 0;
  return <div className="stack">
    <section className="panel stack"><div className="between"><h2>Roll20 controls</h2><span className={`badge ${connected ? "online" : ""}`}>{connected ? "Bridge online" : "Bridge offline"}</span></div>
      <div className="actions"><select aria-label="Published quiz" value={quizId} onChange={e => setQuizId(e.target.value)}><option value="">Select a published quiz</option>{quizzes.map(q => <option value={q.id} key={q.id}>{q.title}</option>)}</select>
        <Button disabled={!quizId || !connected || busy || !!session} onClick={() => control({ action: "start", quizId })}>Start quiz</Button></div>
      <div className="actions">{([["pause","Pause"],["resume","Resume"],["next","Next question"],["reveal","Reveal answer"],["skip","Skip question"],["stop","End quiz"],["reset","Reset session"]] as const).map(([action,label]) =>
        <Button key={action} variant="secondary" disabled={!connected || ((!session) && action !== "reset") || busy} onClick={() => {
          if (action !== "reset" || confirm("Reset the current Roll20 session?")) control({ action });
        }}>{label}</Button>)}</div>
      <div className="actions">{([["handout-setup","Create handout"],["handout-open","Open handout"],["handout-show","Show handout to players"],["handout-refresh","Refresh handout"],["scores","Display leaderboard"]] as const).map(([action,label]) =>
        <Button key={action} variant="secondary" disabled={!connected || busy} onClick={() => control({ action })}>{label}</Button>)}</div>
      <div className="actions">{([["mode-handout","Handout mode"],["mode-hybrid","Hybrid mode"],["mode-chat","Chat mode"]] as const).map(([action,label]) =>
        <Button key={action} variant="ghost" disabled={!connected || busy} onClick={() => control({ action })}>{label}</Button>)}</div>
      {integration?.commands[0]?.status === "error" && ["handout-open","handout-show"].includes(integration.commands[0].payload.action) &&
        <p className="notice">Open PopQuiz — Live Quiz from the Roll20 Journal and use Show to Players there.</p>}
      {integration?.commands[0] && <small className="muted">Last command · {integration.commands[0].payload.action} · {integration.commands[0].status}</small>}
      {!connected && <p className="muted">Use <code>!quiz menu</code> in Roll20 when the bridge is offline.</p>}
    </section>
    {session ? <>
      <section className="panel stack"><div className="between"><div><h2>{session.title}</h2><small>Question {session.index+1} of {session.total} · {session.phase}</small></div><span className="timer"><Clock3 size={22}/>{seconds}s</span></div>
      <progress value={session.index+1} max={session.total}/><p>{session.question}</p><div className="form-grid">
        {session.options.map((o,i) => <div key={i} className={`choice choice-${i}`}>{["A","B","C","D"][i]} · {o}{session.distribution && ` · ${session.distribution[i]} votes`}{session.correct === ["A","B","C","D"][i] && " ✓"}</div>)}
      </div><p className="muted">{session.connected} connected · {session.answered} answered · {session.unanswered} connected and waiting</p>
        {!!session.onlinePlayers?.length && <ul aria-label="Connected players" className="actions">{session.onlinePlayers.map(p => <li className="badge" key={p.id}>{p.name}</li>)}</ul>}
      </section>
      <section className="panel stack"><h2>Live leaderboard</h2><ScoreTable scores={session.scores}/></section><TeamTable scores={session.scores}/>
    </> : <section className="panel empty"><Radio size={28}/><h2>No live session</h2><p className="muted">Start a published quiz here or use the GM controls in Roll20.</p></section>}
  </div>;
}
export function IntegrationPage({ value, issue, revoke, secret, busy, report }: {
  value: Integration | null; issue: (id: string) => void; revoke: (id: string) => void;
  secret: string; busy: boolean; report: (message: string) => void;
}) {
  const [id, setId] = useState(value?.roll20Id ?? "");
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!z.string().regex(/^\d{1,20}$/).safeParse(id.trim()).success) return report("Enter the numeric Roll20 game ID");
    issue(id.trim());
  }
  return <div className="stack">
    <section className="panel stack"><h2>Install the Roll20 Mod</h2><ol className="rank-list"><li>Open the game's Mod Scripts editor in Roll20.</li><li>Download and paste the contents into a new script named PopQuiz.</li><li>In the game chat, enter <code>!quiz menu</code> to check that the script is running.</li></ol><Button variant="secondary" asChild><a href="/PopQuiz.js" download>Download PopQuiz.js</a></Button></section>
    <form className="panel stack" onSubmit={submit}><h2>Connect a campaign</h2><p className="muted">Load the extension from the built <code>apps/browser-extension/dist</code> directory. Enter your PopQuiz URL and the token below, then open the game's text chat.</p>
      <Field label="Roll20 game ID"><input value={id || value?.roll20Id || ""} readOnly={!!value} onChange={e => setId(e.target.value)} required/></Field>
      <Button disabled={busy} type="submit">Issue integration token</Button>
      {secret && <div className="notice stack"><strong>Copy this token now. It is shown once.</strong><input aria-label="New integration token" value={secret} readOnly/><Button variant="secondary" onClick={() => navigator.clipboard.writeText(secret).catch(() => report("Clipboard unavailable. Select and copy the token."))}>Copy token</Button></div>}
      {value?.tokens.map(t => <div className="between list-row" key={t.id}><small>{formatDate(t.createdAt)} · {t.revokedAt ? "Revoked" : "Active"}</small>{!t.revokedAt && <Button variant="danger" disabled={busy} onClick={() => revoke(t.id)}>Revoke</Button>}</div>)}
    </form>
    <section className="panel stack"><h2>Manual import and export</h2><p>Publish a quiz, open Quizzes, and select Roll20 import. Paste the commands into Roll20 text chat in order, or send each line separately. Wait for the import confirmation before using <code>!quiz list</code>.</p><p>At the end of the session, use <code>!quiz export</code> and paste the complete transfer into Session History.</p></section>
  </div>;
}
