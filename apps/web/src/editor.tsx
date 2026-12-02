import { useEffect, useRef, useState, type ReactNode } from "react";
import Papa from "papaparse";
import { ChevronDown, ChevronUp, Copy, GripVertical, Plus, Trash2 } from "lucide-react";
import { defaults, letters, questionSchema, type Question, type Quiz } from "../../../packages/schemas/index";
import { Button } from "./components/button";
import { download } from "./client";

export const blankQuestion = (): Question => ({
  id: crypto.randomUUID(), text: "", options: ["", "", "", ""], correct: "A", explanation: "",
  image: "", source: "", difficulty: "Medium", seconds: 30, points: 1000,
});
export const blankQuiz = (settings = defaults): Quiz => ({
  title: "", description: "", category: "General", difficulty: "Medium", tags: [], settings, questions: [],
});
export const levels = ["Easy", "Medium", "Hard"] as const;
export type EditState = { id?: string; draft: Quiz };
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}
export function Rules({ value, update }: { value: Quiz["settings"]; update: (value: Quiz["settings"]) => void }) {
  const numbers = [["minPercent", "Minimum speed score (%)"], ["maxPercent", "Maximum speed score (%)"], ["streakBonus", "Streak bonus"], ["participation", "Participation points"], ["xp", "XP reward"], ["gold", "Gold reward"]] as const;
  return <div className="form-grid">
    <Field label="Scoring mode"><select value={value.mode} onChange={e => update({ ...value, mode: e.target.value as Quiz["settings"]["mode"] })}>{["classic", "speed", "streak", "team"].map(mode => <option key={mode}>{mode}</option>)}</select></Field>
    {numbers.map(([key,label]) => <Field key={key} label={label}><input type="number" min={0} value={value[key]} onChange={e => update({ ...value, [key]: Number(e.target.value) })}/></Field>)}
    <Field label="Custom reward"><input value={value.reward} maxLength={250} onChange={e => update({ ...value, reward: e.target.value })}/></Field>
    <Field label="Progress automatically"><input type="checkbox" checked={value.autoAdvance} onChange={e => update({ ...value, autoAdvance: e.target.checked })}/></Field>
    <Field label="Reveal when time runs out"><input type="checkbox" checked={value.revealOnTimeout !== false} onChange={e => update({ ...value, revealOnTimeout: e.target.checked })}/></Field>
    <Field label="Reveal when all connected participants answer"><input type="checkbox" checked={value.revealWhenAllAnswered ?? false} onChange={e => update({ ...value, revealWhenAllAnswered: e.target.checked })}/></Field>
    <Field label="Notify players in chat near the deadline"><input type="checkbox" checked={value.countdownNotice ?? false} onChange={e => update({ ...value, countdownNotice: e.target.checked })}/></Field>
    <Field label="Show scores after reveal"><input type="checkbox" checked={value.showScores} onChange={e => update({ ...value, showScores: e.target.checked })}/></Field>
    <div className="wide stack"><strong>Team assignments</strong>
      {value.teams.map((team,i) => <div key={i} className="actions">
        <input aria-label="Roll20 player ID" placeholder="Roll20 player ID" value={team.playerId} onChange={e => update({ ...value, teams: value.teams.map((t,j) => i === j ? { ...t, playerId: e.target.value } : t) })}/>
        <input aria-label="Team name" placeholder="Team name" value={team.name} onChange={e => update({ ...value, teams: value.teams.map((t,j) => i === j ? { ...t, name: e.target.value } : t) })}/>
        <Button variant="ghost" aria-label="Remove assignment" onClick={() => update({ ...value, teams: value.teams.filter((_,j) => j !== i) })}><Trash2 size={16}/></Button>
      </div>)}
      <Button variant="secondary" onClick={() => update({ ...value, teams: [...value.teams, { playerId: "", name: "" }] })}>Add team assignment</Button>
    </div>
  </div>;
}
export function Editor({ edit, update, save, busy, report, regenerate }: {
  edit: EditState; update: (edit: EditState) => void; save: (publish: boolean) => void;
  busy: boolean; report: (message: string) => void; regenerate?: (q: Question) => Promise<Question>;
}) {
  const q = edit.draft;
  const latest = useRef(edit);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  latest.current = edit;
  const [preview, setPreview] = useState<string>();
  const [drag, setDrag] = useState<number>();
  const [generating, setGenerating] = useState<string>();
  const set = (draft: Quiz) => update({ ...edit, draft });
  const put = (index: number, patch: Partial<Question>) => set({ ...q, questions: q.questions.map((item, i) => i === index ? { ...item, ...patch } : item) });
  function move(from: number, to: number) {
    if (to < 0 || to >= q.questions.length || from === to) return;
    const questions = [...q.questions];
    questions.splice(to, 0, questions.splice(from, 1)[0]);
    set({ ...q, questions });
  }
  async function importCsv(file: File) {
    try {
      if (file.size > 200000) throw new Error("CSV file exceeds 200 KB");
      const result = Papa.parse<Record<string, string>>(await file.text(), { header: true, skipEmptyLines: "greedy" });
      if (result.errors.length) throw new Error(result.errors[0].message);
      const incoming = result.data.map(row => questionSchema.parse({
        ...blankQuestion(), text: row.question, options: letters.map(letter => row[letter]),
        correct: row.correct?.trim().toUpperCase(), explanation: row.explanation ?? "",
        seconds: Number(row.seconds || 30), points: Number(row.points || 1000),
      }));
      if (q.questions.length + incoming.length > 40) throw new Error("A quiz can contain up to 40 questions");
      set({ ...q, questions: [...q.questions, ...incoming] });
    } catch (error) { report((error as Error).message); }
  }
  return <div className="stack">
    <section className="panel stack"><h2>Quiz details</h2><div className="form-grid">
      <Field label="Quiz title"><input value={q.title} maxLength={120} onChange={e => set({ ...q, title: e.target.value })}/></Field>
      <Field label="Category"><input value={q.category} maxLength={60} onChange={e => set({ ...q, category: e.target.value })}/></Field>
      <Field label="Difficulty"><select value={q.difficulty} onChange={e => set({ ...q, difficulty: e.target.value as Quiz["difficulty"] })}>{levels.map(l => <option key={l}>{l}</option>)}</select></Field>
      <Field label="Tags (comma-separated)"><input defaultValue={q.tags.join(", ")} onBlur={e => set({ ...q, tags: e.target.value.split(",").map(s => s.trim()).filter(Boolean) })}/></Field>
      <div className="wide"><Field label="Description"><textarea value={q.description} maxLength={1000} onChange={e => set({ ...q, description: e.target.value })}/></Field></div>
    </div></section>
    <details className="panel"><summary>Scoring and rewards</summary><Rules value={q.settings} update={settings => set({ ...q, settings })}/></details>
    <div className="between"><h2>Questions <span className="badge">{q.questions.length}</span></h2><div className="actions"><label className="button secondary upload">Import CSV<input type="file" accept=".csv,text/csv" onChange={e => { if (e.target.files?.[0]) void importCsv(e.target.files[0]); e.target.value = ""; }}/></label><Button disabled={q.questions.length >= 40} onClick={() => set({ ...q, questions: [...q.questions, blankQuestion()] })}><Plus size={16}/> Add question</Button></div></div>
    {q.questions.map((item, i) => <section key={item.id} className="panel stack" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (drag !== undefined) move(drag, i); setDrag(undefined); }}>
      <div className="between"><h3><span draggable onDragStart={e => { e.dataTransfer.setData("text/plain", item.id); setDrag(i); }} onDragEnd={() => setDrag(undefined)} className="grip"><GripVertical size={18}/></span> Question {i + 1}</h3>
        <div className="actions">
          <Button variant="ghost" aria-label="Move up" disabled={!i} onClick={() => move(i,i-1)}><ChevronUp size={17}/></Button>
          <Button variant="ghost" aria-label="Move down" disabled={i === q.questions.length-1} onClick={() => move(i,i+1)}><ChevronDown size={17}/></Button>
          <Button variant="ghost" aria-label="Duplicate question" disabled={q.questions.length >= 40} onClick={() => set({ ...q, questions: [...q.questions.slice(0,i+1), { ...item, id: crypto.randomUUID() }, ...q.questions.slice(i+1)] })}><Copy size={16}/></Button>
          <Button variant="ghost" aria-label="Remove question" onClick={() => set({ ...q, questions: q.questions.filter((_,j) => j !== i) })}><Trash2 size={16}/></Button>
        </div></div>
      <Field label="Question text"><textarea value={item.text} onChange={e => put(i, { text: e.target.value })}/></Field>
      <div className="form-grid">{letters.map((letter,j) => <Field key={letter} label={`Answer ${letter}`}><input value={item.options[j]} onChange={e => { const options = [...item.options] as Question["options"]; options[j] = e.target.value; put(i, { options }); }}/></Field>)}
        <Field label="Correct answer"><select value={item.correct} onChange={e => put(i, { correct: e.target.value as Question["correct"] })}>{letters.map(l => <option key={l}>{l}</option>)}</select></Field>
        <Field label="Time limit (seconds)"><input type="number" min={5} max={600} value={item.seconds} onChange={e => put(i,{ seconds: Number(e.target.value) })}/></Field>
        <Field label="Points"><input type="number" min={1} max={10000} value={item.points} onChange={e => put(i,{ points: Number(e.target.value) })}/></Field>
        <Field label="Question difficulty"><select value={item.difficulty} onChange={e => put(i,{ difficulty: e.target.value as Question["difficulty"] })}>{levels.map(l => <option key={l}>{l}</option>)}</select></Field>
        <Field label="Image URL (HTTPS)"><input value={item.image} onChange={e => put(i,{ image: e.target.value })}/></Field>
        <Field label="Source reference"><input value={item.source} onChange={e => put(i,{ source: e.target.value })}/></Field>
        <Field label="Explanation"><textarea value={item.explanation} onChange={e => put(i,{ explanation: e.target.value })}/></Field>
      </div>
      <div className="actions"><Button variant="secondary" onClick={() => setPreview(preview === item.id ? undefined : item.id)}>Roll20 preview</Button>
      {regenerate && <Button variant="secondary" disabled={!!generating} onClick={async () => {
        setGenerating(item.id);
        try {
          const replacement = await regenerate(item);
          if (!mounted.current) return;
          const current = latest.current;
          update({ ...current, draft: { ...current.draft,
            questions: current.draft.questions.map(question => question.id === item.id ? { ...replacement, id: item.id } : question),
          } });
        } catch (error) {
          if (mounted.current) report((error as Error).message);
        } finally {
          if (mounted.current) setGenerating(undefined);
        }
      }}>{generating === item.id ? "Regenerating…" : "Regenerate question"}</Button>}</div>
      {preview === item.id && <div className="roll-preview stack"><b>POP QUIZ · {q.title}</b><small>Question {i+1} of {q.questions.length}</small><strong>{item.text}</strong>
        {/^(https:\/\/)/.test(item.image) && <img src={item.image} alt="Question preview"/>}
        {item.options.map((option,j) => <div className={`choice choice-${j}`} key={j}>{letters[j]} · {option}</div>)}<small>{item.seconds} seconds · {item.points} points</small>
      </div>}
    </section>)}
    <div className="actions"><Button variant="secondary" onClick={() => download("quiz.json", JSON.stringify(q,null,2))}>Export JSON</Button><Button variant="secondary" disabled={busy || !!generating} onClick={() => save(false)}>Save draft</Button><Button disabled={busy || !!generating || !q.questions.length} onClick={() => save(true)}>Save and publish</Button></div>
  </div>;
}
