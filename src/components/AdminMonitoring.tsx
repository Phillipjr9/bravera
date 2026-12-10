import { useCallback, useEffect, useState, type FormEvent } from "react";

type Role = "super_admin" | "limited_admin" | "compliance" | "teller";
type Case = { id: string; subject: string; description: string; severity: string; status: string; assignee: string | null; created_at: string };
type Note = { id: string; author: string; body: string; created_at: string };

async function request<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status}).`);
  return data as T;
}

export function AdminMonitoring({ role }: { role: Role }) {
  const [cases, setCases] = useState<Case[] | null>(null);
  const [selected, setSelected] = useState<string>("");
  const [notes, setNotes] = useState<Note[]>([]);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [severity, setSeverity] = useState("medium");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const canCreate = role === "super_admin" || role === "limited_admin" || role === "compliance";
  const canInvestigate = canCreate;
  const loadCases = useCallback(async () => {
    const result = await request<{ cases: Case[] }>("/api/staff/cases");
    setCases(result.cases);
  }, []);
  const loadNotes = useCallback(async (id: string) => {
    const result = await request<{ notes: Note[] }>(`/api/staff/cases/${encodeURIComponent(id)}/notes`);
    setNotes(result.notes);
  }, []);
  useEffect(() => { void loadCases().catch((err) => setError(err.message)); }, [loadCases]);
  useEffect(() => {
    let active = true;
    setNotes([]);
    if (selected) request<{ notes: Note[] }>(`/api/staff/cases/${encodeURIComponent(selected)}/notes`).then((result) => { if (active) setNotes(result.notes); }).catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [selected]);
  async function create(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const result = await request<{ id: string }>("/api/staff/cases", "POST", { subject, description, severity });
      setSubject(""); setDescription(""); setSelected(result.id); await loadCases();
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to create case."); }
    finally { setBusy(false); }
  }
  async function changeStatus(status: string) {
    setBusy(true); setError("");
    try { await request(`/api/staff/cases/${encodeURIComponent(selected)}`, "PATCH", { status }); await loadCases(); }
    catch (err) { setError(err instanceof Error ? err.message : "Unable to update case."); }
    finally { setBusy(false); }
  }
  async function addNote(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError("");
    try { await request(`/api/staff/cases/${encodeURIComponent(selected)}/notes`, "POST", { body: note }); setNote(""); await Promise.all([loadNotes(selected), loadCases()]); }
    catch (err) { setError(err instanceof Error ? err.message : "Unable to add note."); }
    finally { setBusy(false); }
  }
  const active = cases?.find((item) => item.id === selected);
  return <>
    <div className="ac-info"><div><strong>Internal investigation queue</strong><p>Cases and notes are stored in the database. This queue does not automatically monitor transactions or file SARs with an external authority.</p></div></div>
    {error && <p className="ac-error" role="alert">{error}</p>}
    <div className="ac-two"><div className="ac-panel ac-pad"><h2>Cases</h2><p>Showing up to 200 most recently updated cases.</p>{!cases ? <p>Loading cases…</p> : cases.length === 0 ? <p>No cases yet.</p> : <div className="ac-case-list">{cases.map((item) => <button key={item.id} className={selected === item.id ? "active" : ""} onClick={() => setSelected(item.id)}><strong>{item.subject}</strong><small>{item.severity} · {item.status.replace(/_/g, " ")}</small></button>)}</div>}</div>
    <div className="ac-panel ac-pad"><h2>Create a case</h2><p>Available to Full Administrator, Limited Admin, and Compliance roles.</p><form onSubmit={create}><label>Subject<input value={subject} maxLength={160} onChange={(e) => setSubject(e.target.value)} required disabled={!canCreate || busy} /></label><label>Description<textarea value={description} maxLength={4000} onChange={(e) => setDescription(e.target.value)} required disabled={!canCreate || busy} /></label><label>Severity<select value={severity} onChange={(e) => setSeverity(e.target.value)} disabled={!canCreate || busy}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label><button className="ac-primary" disabled={!canCreate || busy}>Create case</button></form></div></div>
    {active && <div className="ac-panel ac-pad" style={{ marginTop: 20 }}><h2>{active.subject}</h2><p>{active.description}</p><p>Severity: {active.severity} · Status: {active.status} · Created {new Date(active.created_at).toLocaleString()}</p><div className="ac-disabled-actions"><button disabled={!canInvestigate || busy} onClick={() => changeStatus("investigating")}>Investigating</button><button disabled={!canInvestigate || busy} onClick={() => changeStatus("escalated")}>Escalate</button><button disabled={!canCreate || busy} onClick={() => changeStatus("dismissed")}>Dismiss</button><button disabled title="External SAR filing is not connected">File SAR (not connected)</button></div><h2 style={{ marginTop: 28 }}>Case notes</h2>{notes.length ? notes.map((entry) => <p key={entry.id}><strong>{entry.author}</strong> · {new Date(entry.created_at).toLocaleString()}<br />{entry.body}</p>) : <p>No notes yet.</p>}<form onSubmit={addNote}><label>Add a note<textarea maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} required /></label><button className="ac-primary" disabled={busy}>Add note</button></form></div>}
  </>;
}
