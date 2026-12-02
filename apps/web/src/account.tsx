import { useEffect, useState, type FormEvent } from "react";
import { request } from "./client";
import { Button } from "./components/button";
import { Field } from "./editor";

type Member = { user: { id: string; email: string; role: string } };
type Action = (run: () => Promise<void>, message?: string, reload?: boolean) => Promise<void>;

export function Members({ base, act, busy, report }: { base: string; act: Action; busy: boolean; report: (error: string) => void }) {
  const [members, setMembers] = useState<Member[]>([]);
  useEffect(() => {
    let current = true;
    void request<Member[]>(base + "/members").then(items => { if (current) setMembers(items); }).catch(error => {
      if (current) report(error.message);
    });
    return () => { current = false; };
  }, [base, report]);
  const reload = async () => setMembers(await request<Member[]>(base + "/members"));
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = new FormData(form);
    void act(async () => {
      await request(base + "/members", "POST", { email: values.get("email"), initialPassword: values.get("initialPassword") || undefined });
      form.reset();
      await reload();
    }, "Campaign member added.", false);
  }
  return <section className="panel stack">
    <h2>Campaign access</h2>
    <p className="muted">Add an existing GM by email, or set an initial password for a new account.</p>
    {members.map(({ user }) => <div className="between list-row" key={user.id}><strong>{user.email}</strong>
      {user.role === "ADMIN" ? <span className="badge">Administrator</span> : <Button variant="danger" disabled={busy} onClick={() => {
        if (confirm("Remove this GM’s access to the campaign?")) void act(async () => {
          await request(base + "/members/" + user.id, "DELETE"); await reload();
        }, "Campaign access removed.", false);
      }}>Remove access</Button>}
    </div>)}
    <form className="stack" onSubmit={submit}>
      <div className="form-grid"><Field label="GM email"><input name="email" type="email" required/></Field>
        <Field label="Initial password"><input name="initialPassword" type="password" minLength={14} autoComplete="new-password"/></Field></div>
      <Button type="submit" disabled={busy}>Add GM</Button>
    </form>
  </section>;
}
export function Password({ act, busy }: { act: Action; busy: boolean }) {
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    void act(async () => { await request("/password", "POST", values); form.reset(); }, "Password changed. Other dashboard sessions were signed out.", false);
  }
  return <form className="panel stack" onSubmit={submit}>
    <h2>Change your password</h2>
    <div className="form-grid"><Field label="Current password"><input name="password" type="password" autoComplete="current-password" required/></Field>
      <Field label="New password"><input name="nextPassword" type="password" minLength={14} autoComplete="new-password" required/></Field></div>
    <Button type="submit" disabled={busy}>Change password</Button>
  </form>;
}
