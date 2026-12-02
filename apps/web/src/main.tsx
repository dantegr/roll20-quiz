import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import { BookOpen, Boxes, ChartNoAxesColumn, Clock3, Dices, LayoutDashboard, Link2, LogOut, Plus, Radio, Search, Settings, Sparkles, Trophy, Users } from "lucide-react";
import { Members, Password } from "./account";
import { Button } from "./components/button";
import { request, download } from "./client";
import { blankQuiz, Editor, Field, Rules, type EditState } from "./editor";
import { aggregate, GeneratePage, History, initialGeneration, IntegrationPage, Live, OverviewPage, ScoreTable, TeamTable, type Overview, type Player, type Integration } from "./views";
import { defaults, quizSchema, type Question, type Quiz, type Snapshot } from "../../../packages/schemas/index";
import "./style.css";

const nav = [
  ["Overview", LayoutDashboard], ["Quizzes", BookOpen], ["Question Bank", Boxes], ["AI Quiz Generator", Sparkles],
  ["Live Sessions", Radio], ["Players", Users], ["Leaderboards", Trophy], ["Session History", Clock3],
  ["Roll20 Integration", Link2], ["Settings", Settings],
] as const;
const descriptions: Record<string,string> = {
  Overview: "Manage quizzes, live sessions, and scores for your Roll20 campaign.",
  Quizzes: "Build, publish, and take your quizzes into Roll20.",
  "Question Bank": "Find questions across the campaign and reuse them in new drafts.",
  "AI Quiz Generator": "Generate questions from a topic or your own campaign material.",
  "Live Sessions": "Control the current game and see results as players answer.",
  Players: "Roll20 players recorded in completed sessions.",
  Leaderboards: "Campaign-wide rankings from completed sessions.",
  "Session History": "Review completed games or import results from Roll20.",
  "Roll20 Integration": "Install the Mod script and connect the GM’s browser.",
  Settings: "Manage campaigns and default quiz rules.",
};
type Me = { email: string; role: string; ai: boolean; campaigns: { id: string; name: string; demo: boolean }[] };
type Row = { id: string; draft: Quiz; versions: { id: string }[]; updatedAt: string };
type Data = { overview: Overview; quizzes: Row[]; sessions: Snapshot[]; players: Player[]; integration: Integration | null; settings: Quiz["settings"] };

function Brand() {
  return <div className="brand"><div className="brand-icon"><Dices size={22}/></div><div><b>PopQuiz</b><small>FOR ROLL20</small></div></div>;
}
function App() {
  const [me, setMe] = useState<Me | null>();
  const [setup, setSetup] = useState(false);
  const [campaign, setCampaign] = useState("");
  const [page, setPage] = useState("Overview");
  const [data, setData] = useState<Data>();
  const [edit, setEdit] = useState<EditState>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [sort, setSort] = useState("recent");
  const [commands, setCommands] = useState<string[]>([]);
  const [secret, setSecret] = useState("");
  const [generation, setGeneration] = useState(initialGeneration);
  const [regenerate, setRegenerate] = useState(false);
  const [clock, setClock] = useState(Date.now);
  const [name, setName] = useState("");
  const [rules, setRules] = useState<Quiz["settings"]>();
  const loadVersion = useRef(0);
  const cmdRef = useRef<HTMLDialogElement>(null);
  const base = "/campaigns/" + campaign;
  const refreshMe = useCallback(async () => {
    const current = await request<Me>("/me");
    setMe(current);
    setCampaign(prior => current.campaigns.some(c => c.id === prior) ? prior : current.campaigns.find(c => !c.demo)?.id ?? current.campaigns[0]?.id ?? "");
    return current;
  }, []);
  const refresh = useCallback(async () => {
    const version = ++loadVersion.current;
    const [overview, quizzes, sessions, players, integration, settings] = await Promise.all([
      request<Overview>(base + "/overview"), request<Row[]>(base + "/quiz-list"),
      request<Snapshot[]>(base + "/sessions"), request<Player[]>(base + "/players"),
      request<Integration | null>(base + "/integration"), request<Quiz["settings"]>(base + "/settings"),
    ]);
    if (version === loadVersion.current) setData({ overview, quizzes, sessions, players, integration, settings });
  }, [base]);
  useEffect(() => {
    void refreshMe().catch(async () => {
      try { setSetup((await request<{required:boolean}>("/bootstrap")).required); }
      catch (err) { setError((err as Error).message); }
      setMe(null);
    });
  }, [refreshMe]);
  useEffect(() => {
    if (!campaign) return;
    const update = () => { void refresh().catch(err => setError(err.message)); };
    update();
    const socket = io({ auth: { campaignId: campaign }, transports: ["websocket"] });
    socket.on("change", update);
    const interval = setInterval(update, 15000);
    return () => { ++loadVersion.current; clearInterval(interval); socket.disconnect(); };
  }, [campaign, refresh]);
  useEffect(() => {
    if (page !== "Live Sessions") return;
    const tick = setInterval(() => setClock(Date.now()), 250);
    return () => clearInterval(tick);
  }, [page]);
  useEffect(() => { if (commands.length && !cmdRef.current?.open) cmdRef.current?.showModal(); }, [commands]);

  function navigate(next: string) {
    setPage(next); setEdit(undefined); setSearch(""); setDifficulty(""); setError(""); setNotice(""); setSecret(""); setRules(undefined);
  }
  async function act(run: () => Promise<void>, message?: string, reload = true) {
    setError(""); setNotice(""); setBusy(true);
    try { await run(); if (reload && campaign) await refresh(); if (message) setNotice(message); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  function login(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    void act(async () => { await request(setup ? "/bootstrap" : "/login", "POST", fields); await refreshMe(); }, undefined, false);
  }
  function editQuiz(value: EditState, ai = false) {
    navigate("Quizzes"); setEdit(value); setRegenerate(ai);
  }
  function save(publish: boolean) {
    if (!edit) return;
    void act(async () => {
      const row = await request<Row>(base + (edit.id ? "/quizzes/" + edit.id : "/quizzes"), edit.id ? "PUT" : "POST", edit.draft);
      setEdit({ ...edit, id: row.id });
      if (publish) await request(base + "/quizzes/" + row.id + "/publish", "POST");
    }, publish ? "Quiz published." : "Draft saved.");
  }
  async function importJson(file: File) {
    try {
      if (file.size > 400000) throw new Error("JSON file exceeds 400 KB");
      const value = quizSchema.parse(JSON.parse(await file.text()));
      editQuiz({ draft: value });
    } catch (err) { setError((err as Error).message); }
  }
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setNotice("Copied to clipboard."); setError(""); }
    catch { setError("Clipboard unavailable. Select the text and copy it manually."); }
  }
  const create = () => editQuiz({ draft: blankQuiz(data?.settings ?? defaults) });
  const selected = me?.campaigns.find(c => c.id === campaign);
  const completed = data?.sessions.filter(s => s.phase === "completed") ?? [];
  const scoreRows = page === "Leaderboards" ? aggregate(completed) : [];
  const query = search.toLowerCase().trim();
  const quizzes = data?.quizzes.filter(({draft}) => (!difficulty || draft.difficulty === difficulty) &&
    [draft.title, draft.description, draft.category, ...draft.tags].some(s => s.toLowerCase().includes(query)))
    .sort((a,b) => sort === "title" ? a.draft.title.localeCompare(b.draft.title) : b.updatedAt.localeCompare(a.updatedAt)) ?? [];
  if (!me) return <main className="login-page"><section className="panel login-panel stack"><Brand/>
    {me === undefined ? <p>Loading PopQuiz…</p> : <form className="stack" onSubmit={login}><div><h1>{setup ? "Set up PopQuiz" : "Sign in"}</h1><p className="muted">{setup ? "Create the first administrator account." : "Manage your Roll20 quizzes and sessions."}</p></div>
      {error && <p role="alert" className="error">{error}</p>}
      <Field label="Email"><input name="email" type="email" autoComplete="email" required/></Field>
      <Field label="Password"><input name="password" type="password" minLength={setup ? 14 : undefined} autoComplete={setup ? "new-password" : "current-password"} required/></Field>
      {setup && <Field label="Server setup token"><input name="setupToken" type="password" required/></Field>}
      <Button type="submit" disabled={busy}>{busy ? "Working…" : setup ? "Create administrator" : "Sign in"}</Button>
    </form>}</section></main>;
  return <div className="layout">
    <aside className="sidebar"><Brand/><nav aria-label="Dashboard">{nav.map(([title, Icon]) => <button key={title} aria-current={page === title ? "page" : undefined} onClick={() => navigate(title)}><Icon size={18}/>{title}</button>)}</nav>
      <div className="sidebar-foot"><small>Unofficial Roll20 companion</small><Button variant="ghost" onClick={() => void act(async () => {
        await request("/logout","POST"); setMe(null); setSetup(false); setCampaign(""); setData(undefined); navigate("Overview");
      }, undefined, false)}><LogOut size={16}/> Sign out</Button></div></aside>
    <div className="workspace"><header className="top"><div className="actions breadcrumb"><ChartNoAxesColumn size={17}/> GM Workspace <span>/</span> <strong>{page}</strong></div><div className="actions">
      {me.campaigns.length > 0 && <select aria-label="Campaign" value={campaign} onChange={e => { setData(undefined); setCampaign(e.target.value); navigate(page); }}>{me.campaigns.map(c => <option key={c.id} value={c.id}>{c.name}{c.demo ? " (demo)" : ""}</option>)}</select>}
      <Button className="mobile-signout" aria-label="Sign out" variant="ghost" onClick={() => void act(async () => { await request("/logout","POST"); setMe(null); setCampaign(""); setData(undefined); navigate("Overview"); }, undefined, false)}><LogOut size={17}/></Button><div className="avatar" title={me.email}>{me.email.slice(0,2).toUpperCase()}</div></div></header>
    <main className="content"><div className="page-title between"><div><h1>{edit ? (edit.id ? "Edit quiz" : "New quiz") : page}</h1><p className="muted">{edit ? "Build and preview your Roll20 question cards." : descriptions[page]}</p></div>
      {edit ? <Button variant="secondary" onClick={() => navigate("Quizzes")}>Back to quizzes</Button> : (page === "Overview" || page === "Quizzes") && data && <Button onClick={create}><Plus size={17}/> New quiz</Button>}</div>
    {selected?.demo && <p className="notice">Demo campaign · contains sample quiz and result data.</p>}
    {error && <p className="error" role="alert">{error}</p>}{notice && <p className="notice" role="status">{notice}</p>}
    {!data && <div className="panel empty">{campaign ? "Loading campaign…" : "Create a campaign in Settings to begin."}</div>}
    {data && page === "Overview" && <OverviewPage data={data.overview} create={create} navigate={navigate}/>}
    {data && page === "Quizzes" && (edit ? <Editor key={edit.id ?? "new"} edit={edit} update={setEdit} save={save} busy={busy} report={setError}
      regenerate={me.ai ? async q => (await request<{questions:Question[]}>(base + "/generate", "POST", {
        ...(regenerate ? generation : { ...initialGeneration, topic: edit.draft.title.trim() || edit.draft.category }), count: 1, seconds: q.seconds, points: q.points, difficulty: q.difficulty,
        instructions: ((regenerate ? generation.instructions : "") + "\nReplace this question with a fresh question about the same subject: " + q.text).slice(0,4000),
      })).questions[0] : undefined}/> : <div className="stack">
      <section className="panel between"><div className="actions"><label className="search"><Search size={16}/><input aria-label="Search quizzes" placeholder="Search quizzes" value={search} onChange={e => setSearch(e.target.value)}/></label>
      <select aria-label="Difficulty filter" value={difficulty} onChange={e => setDifficulty(e.target.value)}><option value="">All difficulties</option>{["Easy","Medium","Hard"].map(d => <option key={d}>{d}</option>)}</select>
      <select aria-label="Sort quizzes" value={sort} onChange={e => setSort(e.target.value)}><option value="recent">Recently edited</option><option value="title">Title</option></select></div>
      <label className="button secondary upload">Import JSON<input type="file" accept=".json,application/json" onChange={e => { if (e.target.files?.[0]) void importJson(e.target.files[0]); e.target.value = ""; }}/></label></section>
      {quizzes.length ? quizzes.map(row => <section key={row.id} className="panel quiz-row between"><div><div className="actions"><h2>{row.draft.title}</h2><span className="badge">{row.versions.length ? "Published" : "Draft"}</span></div><small>{row.draft.category} · {row.draft.difficulty} · {row.draft.questions.length} questions</small></div>
      <div className="actions"><Button variant="secondary" onClick={() => editQuiz({ id: row.id, draft: row.draft })}>Edit</Button>
      <Button variant="ghost" onClick={() => editQuiz({ draft: { ...row.draft, title: (row.draft.title + " (copy)").slice(0,120), questions: row.draft.questions.map(q => ({ ...q, id: crypto.randomUUID() })) } })}>Duplicate</Button>
      <Button variant="ghost" onClick={() => download("quiz.json",JSON.stringify(row.draft,null,2))}>Export JSON</Button>
      {row.versions[0] && <Button variant="secondary" disabled={busy} onClick={() => void act(async () => setCommands(await request(base + "/versions/" + row.versions[0].id + "/commands")), undefined, false)}>Roll20 import</Button>}
      <Button variant="danger" disabled={busy} onClick={() => { if (confirm(`Archive "${row.draft.title}"?`)) void act(async () => { await request(base + "/quizzes/" + row.id, "DELETE"); }, "Quiz archived."); }}>Delete</Button></div>
      </section>) : <section className="panel empty"><BookOpen size={25}/><h2>{query ? "No matching quizzes" : "No quizzes yet"}</h2></section>}</div>)}
    {data && page === "Question Bank" && <section className="panel stack"><label className="search"><Search size={16}/><input aria-label="Search question bank" placeholder="Search questions" value={search} onChange={e => setSearch(e.target.value)}/></label>
      {data.quizzes.flatMap(row => row.draft.questions.filter(q => q.text.toLowerCase().includes(query)).map(q => <div className="between list-row" key={row.id + q.id}><div><strong>{q.text}</strong><small>{row.draft.title} · {q.difficulty}</small></div><Button variant="secondary" onClick={() => editQuiz({ draft: { ...blankQuiz(data.settings), questions: [{ ...q, id: crypto.randomUUID() }] } })}>Use in a new quiz</Button></div>))}
      {!data.quizzes.some(r => r.draft.questions.some(q => q.text.toLowerCase().includes(query))) && <p className="muted">No matching questions.</p>}
    </section>}
    {data && page === "AI Quiz Generator" && <GeneratePage enabled={me.ai} busy={busy} data={generation} update={setGeneration} report={setError} submit={() => void act(async () => {
      const response = await request<{questions:Question[]}>(base + "/generate","POST",generation);
      editQuiz({ draft: { ...blankQuiz(data.settings), title: generation.topic.slice(0,120), difficulty: generation.difficulty, questions: response.questions } }, true);
    }, "Review the generated draft before publishing.", false)}/>}
    {data && page === "Live Sessions" && <Live key={campaign} session={data.sessions.find(s => s.id === data.integration?.activeSessionId && s.phase !== "completed")} integration={data.integration} clock={clock}
      quizzes={data.quizzes.flatMap(q => q.versions[0] ? [{ id: q.versions[0].id, title: q.draft.title }] : [])}
      busy={busy} control={command => void act(async () => { await request(base + "/controls","POST",command); }, "Command queued for Roll20.")}/>}
    {data && page === "Players" && <section className="panel stack">{data.players.length ? data.players.map(p => <div key={p.id} className="between list-row"><strong>{p.name}</strong><code>{p.roll20Id}</code></div>) : <p className="muted">No players have completed a recorded session.</p>}</section>}
    {data && page === "Leaderboards" && <div className="stack"><section className="panel stack"><ScoreTable scores={scoreRows}/></section><TeamTable scores={scoreRows}/></div>}
    {data && page === "Session History" && <History key={campaign} sessions={completed} busy={busy} importResult={text => void act(async () => { await request(base + "/sessions/import","POST",{text}); }, "Results imported.")}/>}
    {data && page === "Roll20 Integration" && <IntegrationPage key={campaign} value={data.integration} busy={busy} secret={secret} report={setError}
      issue={roll20Id => void act(async () => setSecret((await request<{token:string}>(base + "/integration","POST",{roll20Id})).token))}
      revoke={id => { if (confirm("Revoke this integration token?")) void act(async () => { await request(base + "/integration/tokens/" + id,"DELETE"); setSecret(""); }, "Token revoked."); }}/>}
    {page === "Settings" && <div className="stack">
      <Password act={act} busy={busy}/>
      {campaign && me.role === "ADMIN" && <Members key={campaign} base={base} act={act} busy={busy} report={setError}/>}
      {me.role === "ADMIN" && <form className="panel stack" onSubmit={e => { e.preventDefault(); void act(async () => {
        const created = await request<{id:string}>("/campaigns","POST",{name}); await refreshMe(); setName(""); setData(undefined); setCampaign(created.id);
      }, "Campaign created.", false); }}><h2>Create a campaign</h2><Field label="Campaign name"><input required value={name} onChange={e => setName(e.target.value)}/></Field><Button disabled={busy} type="submit">Create campaign</Button></form>}
      {data && <section className="panel stack"><h2>Default rules for new quizzes</h2><Rules value={rules ?? data.settings} update={setRules}/><Button disabled={busy} onClick={() => void act(async () => { await request(base + "/settings","PUT",rules ?? data.settings); }, "Settings saved.")}>Save settings</Button></section>}</div>}
    </main></div>
    <dialog ref={cmdRef} onClose={() => setCommands([])}><div className="stack"><div className="between"><h2>Roll20 import commands</h2><Button variant="ghost" onClick={() => cmdRef.current?.close()}>Close</Button></div>
      <p className="muted">Send all lines as a GM, in order. If multiline paste is unavailable, send each line separately.</p>
      <textarea aria-label="Roll20 import commands" readOnly rows={8} value={commands.join("\n")}/><div className="actions">
      <Button onClick={() => void copy(commands.join("\n"))}>Copy commands</Button>
      <Button variant="secondary" onClick={() => download("roll20-import.txt",commands.join("\n"),"text/plain")}>Download commands</Button></div>
      {notice && <small role="status">{notice}</small>}{error && <small role="alert">{error}</small>}</div></dialog>
  </div>;
}
createRoot(document.getElementById("root")!).render(<App/>);
