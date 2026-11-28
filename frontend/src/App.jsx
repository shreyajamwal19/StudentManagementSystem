import React, { useEffect, useState } from "react";
import { api, login, setToken, setUnauthorizedHandler } from "./api.js";

/* ---------- small helpers ---------- */
const short = (h) => (h ? `${h.slice(0, 8)}…${h.slice(-4)}` : "");
const fmtTime = (ts) => new Date(ts * 1000).toISOString().replace("T", " ").slice(0, 19) + " UTC";
const STAGES = ["Entered", "Submitted", "Moderated", "Approved", "Locked"];
const BADGE = { Entered: "bg-slate-200 text-slate-800", Submitted: "bg-sky-100 text-sky-800", Moderated: "bg-violet-100 text-violet-800", Approved: "bg-amber-100 text-amber-800",
  Locked: "bg-emerald-100 text-emerald-800", CorrectionRequested: "bg-rose-100 text-rose-800", CorrectionAuthorized: "bg-rose-100 text-rose-800" };
const ROLE_NAME = { FACULTY: "Faculty (teacher)", MODERATOR: "Moderator (reviewer)", EXAM_ADMIN: "Exam admin", STUDENT: "Student" };

// What each action does and who may do it (mirrors the backend rules; the SERVER and the smart contract are what actually enforce them).
const ACTIONS = {
  update_marks: { label: "Change marks", role: "FACULTY", from: ["Entered"], needs: "marks", help: "Teacher edits the marks before submitting." },
  submit: { label: "Submit for review", role: "FACULTY", from: ["Entered"], help: "Teacher sends the marks to the moderator." },
  moderate: { label: "Mark as reviewed", role: "MODERATOR", from: ["Submitted"], help: "Moderator reviews the submitted marks." },
  approve: { label: "Approve", role: "MODERATOR", from: ["Moderated"], help: "Moderator approves the marks." },
  reject: { label: "Reject (send back)", role: "MODERATOR", from: ["Moderated"], needs: "reason", help: "Moderator sends the marks back to the teacher." },
  lock: { label: "Lock (final)", role: "EXAM_ADMIN", from: ["Approved"], help: "Exam admin makes the marks final." },
  request_correction: { label: "Request a correction", role: "FACULTY", from: ["Locked"], needs: "reason", help: "Teacher asks to fix a locked record (needs a reason)." },
  authorize_correction: { label: "Authorize correction", role: "EXAM_ADMIN", from: ["CorrectionRequested"], help: "Exam admin allows the correction." },
  apply_correction: { label: "Enter corrected marks", role: "FACULTY", from: ["CorrectionAuthorized"], needs: "marks", help: "Teacher enters the new marks; it goes through review again." },
};

function friendly(e) {
  const m = String(e.message || e);
  if (m === "Failed to fetch" || m.includes("NetworkError")) return "Cannot reach the backend, or it crashed. Look at the backend terminal for the error, then restart it with ./scripts/start_backend.sh";
  if (m.startsWith("503")) return `The blockchain or database is not available. (${m.slice(5)})`;
  if (m.startsWith("403")) return `Blocked: you are not allowed to do this. (${m.slice(5)})`;
  if (m.startsWith("409")) return `Blocked: not allowed in the record's current state. (${m.slice(5)})`;
  if (m.startsWith("422")) return `Invalid input. (${m.slice(5)})`;
  if (m.startsWith("401")) return `Please sign in again. (${m.slice(5)})`;
  return m;
}

const Card = ({ title, hint, children, className = "" }) => (
  <section className={`rounded-xl border border-slate-200 bg-white p-5 shadow-sm ${className}`}>
    {title && <h2 className="text-base font-semibold text-slate-900">{title}</h2>}
    {hint && <p className="mb-3 mt-1 text-sm text-slate-500">{hint}</p>}
    {children}
  </section>
);
const Btn = ({ tone = "indigo", className = "", ...p }) => {
  const c = { indigo: "bg-indigo-600 hover:bg-indigo-700", red: "bg-red-600 hover:bg-red-700", slate: "bg-slate-600 hover:bg-slate-700", green: "bg-emerald-600 hover:bg-emerald-700" }[tone];
  return <button className={`rounded-lg px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40 ${c} ${className}`} {...p} />;
};
const Input = ({ label, ...p }) => (
  <label className="flex flex-col text-xs font-medium text-slate-600">{label}
    <input className="mt-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900" {...p} /></label>
);
const Badge = ({ s }) => <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${BADGE[s] || "bg-slate-100"}`}>{s}</span>;
const Note = ({ tone = "red", children }) => {
  const c = { red: "bg-red-50 text-red-800 border-red-200", green: "bg-emerald-50 text-emerald-900 border-emerald-200", amber: "bg-amber-50 text-amber-900 border-amber-200", blue: "bg-sky-50 text-sky-900 border-sky-200" }[tone];
  return <div className={`mt-3 rounded-lg border p-3 text-sm ${c}`}>{children}</div>;
};

/* ---------- login ---------- */
function Login({ onLogin }) {
  const [u, setU] = useState(""), [p, setP] = useState(""), [err, setErr] = useState("");
  const go = async () => { try { setErr(""); const r = await login(u, p); onLogin({ username: u, role: r.role }); } catch (e) { setErr(friendly(e)); } };
  return (
    <div className="mx-auto mt-20 max-w-md px-4">
      <h1 className="mb-1 text-2xl font-bold">Academic Records Prototype</h1>
      <p className="mb-4 text-sm text-slate-600">A normal database (System A) compared with a database protected by a blockchain (System B).</p>
      <Card title="Sign in">
        <div className="flex flex-col gap-3">
          <Input label="Username" placeholder="fac01, moderator1, admin1 or st0001" value={u} onChange={(e) => setU(e.target.value)} />
          <Input label="Password" type="password" value={p} onChange={(e) => setP(e.target.value)} onKeyDown={(e) => e.key === "Enter" && go()} />
          <Btn onClick={go}>Sign in</Btn>
          {err && <Note>{err}</Note>}
        </div>
      </Card>
    </div>
  );
}

/* ---------- home ---------- */
const TRY = {
  FACULTY: ["Go to “Find records” and open an Entered record (try CS101, status Entered).", "In “Change marks”, change the marks, then submit for review.", "Switch the toggle to “Try things I should not be allowed to do” and press Approve: the system refuses.", "Open “Blockchain trail” to see every step recorded."],
  MODERATOR: ["Find a Submitted record and mark it as reviewed, then approve it.", "Check the “Blockchain trail”: each step is a separate blockchain transaction."],
  EXAM_ADMIN: ["Find an Approved record and lock it.", "Open “Check for tampering”, verify a record (it should match).", "Use the tamper demo to secretly change the database, then verify again: the change is caught."],
  STUDENT: ["Open “Find records” to see your own final (Locked) marks.", "Open “Blockchain trail” for a record to see its history."],
};
function Home({ role, go }) {
  const [o, setO] = useState(null);
  useEffect(() => { if (role !== "STUDENT") api("/api/overview").then(setO).catch(() => {}); }, [role]);
  const total = o ? Object.values(o.status_b).reduce((a, b) => a + b, 0) : null;
  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="lg:col-span-3" title="The idea in one minute" hint="Marks are stored in a normal database. A blockchain keeps a tamper-proof “fingerprint” (hash) of every record, so secret changes can be caught.">
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-lg bg-slate-50 p-3 text-sm"><b>System A — normal database.</b><br />Has logins, roles and an audit log. If someone edits the database directly, nothing notices.</div>
          <div className="rounded-lg bg-indigo-50 p-3 text-sm"><b>System B — database + blockchain.</b><br />Same rules, plus every change is recorded on a blockchain (Hyperledger Besu). A later check compares the database with the blockchain.</div>
          <div className="rounded-lg bg-emerald-50 p-3 text-sm"><b>What it proves.</b><br />The blockchain does not stop someone editing the database — it makes the edit <u>detectable</u>. It is a little slower because it waits for the blockchain.</div>
        </div>
      </Card>
      <Card title="Live numbers">
        {o ? (<dl className="grid grid-cols-[9rem_1fr] gap-y-1.5 text-sm">
          <dt className="text-slate-500">Records stored</dt><dd className="font-semibold">{total?.toLocaleString()}</dd>
          <dt className="text-slate-500">Recorded on blockchain</dt><dd className="font-semibold">{o.records_anchored?.toLocaleString()}</dd>
          <dt className="text-slate-500">Latest block</dt><dd>{o.chain ? o.chain.block_number : "blockchain not reachable"}</dd>
          <dt className="text-slate-500">Network</dt><dd>{o.chain ? `QBFT, chain ${o.chain.chain_id}` : "-"}</dd></dl>) : <p className="text-sm text-slate-500">{role === "STUDENT" ? "Not shown for students." : "Loading…"}</p>}
        {o?.demo_mode && <Note tone="amber">Demo mode is ON: the tamper demo is available to the exam admin.</Note>}
      </Card>
      <Card className="lg:col-span-2" title={`What to try as ${ROLE_NAME[role]}`}>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm">{TRY[role].map((t) => <li key={t}>{t}</li>)}</ol>
        <div className="mt-4 flex flex-wrap gap-2"><Btn onClick={() => go("records")}>Find records</Btn><Btn tone="slate" onClick={() => go("results")}>See the experiment results</Btn></div>
      </Card>
      <Card className="lg:col-span-3" title="Words you will see">
        <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-2">
          <div><dt className="font-medium">Hash / fingerprint</dt><dd className="text-slate-600">A short code computed from a record. Change one digit of the marks and the code changes completely.</dd></div>
          <div><dt className="font-medium">Anchored</dt><dd className="text-slate-600">The record’s fingerprint has been saved on the blockchain.</dd></div>
          <div><dt className="font-medium">Block / transaction</dt><dd className="text-slate-600">A transaction is one saved action; blocks are the batches of transactions that make up the chain.</dd></div>
          <div><dt className="font-medium">Tampering</dt><dd className="text-slate-600">Secretly changing data, for example editing the database directly instead of using the app.</dd></div>
        </dl>
      </Card>
    </div>
  );
}

/* ---------- find records ---------- */
function Records({ system, selected, onSelect, go }) {
  const [q, setQ] = useState({ student_id: "", course_id: "", status: "" }), [rows, setRows] = useState([]), [err, setErr] = useState(""), [page, setPage] = useState(0), [loading, setLoading] = useState(false);
  const PAGE = 20;
  const search = async (p = 0, qq = q) => {
    try { setErr(""); setLoading(true);
      const params = new URLSearchParams({ limit: String(PAGE), offset: String(p * PAGE), ...Object.fromEntries(Object.entries(qq).filter(([, v]) => v)) });
      setRows(await api(`/api/${system}/records?${params}`)); setPage(p); } catch (e) { setErr(friendly(e)); } finally { setLoading(false); }
  };
  useEffect(() => { search(0, q); }, [system]);
  const chip = (s) => { const n = { ...q, status: s }; setQ(n); search(0, n); };
  return (
    <Card title="Find a student record" hint="Pick a record to work with. Teachers only see their own course; students only see their own final marks.">
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <Input label="Student ID" placeholder="ST0001" value={q.student_id} onChange={(e) => setQ({ ...q, student_id: e.target.value })} />
        <Input label="Course" placeholder="CS101" value={q.course_id} onChange={(e) => setQ({ ...q, course_id: e.target.value })} />
        <Btn onClick={() => search(0)}>Search</Btn>
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5 text-xs"><span className="py-1 text-slate-500">Status:</span>
        {["", ...STAGES].map((s) => (<button key={s} onClick={() => chip(s)} className={`rounded-full border px-3 py-1 ${q.status === s ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white hover:bg-slate-100"}`}>{s || "All"}</button>))}</div>
      {err && <Note>{err}</Note>}
      <div className="overflow-x-auto"><table className="w-full text-sm">
        <thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Record</th><th>Student</th><th>Course</th><th>Assessment</th><th>Marks</th><th>Status</th><th></th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.record_id} className={`border-b ${selected === r.record_id ? "bg-indigo-50" : "hover:bg-slate-50"}`}>
            <td className="py-2 font-mono text-xs">{r.record_id}</td><td>{r.student_id}</td><td>{r.course_id}</td><td>{r.assessment_id}</td>
            <td>{r.marks_obtained} <span className="text-slate-400">/ {r.max_marks}</span></td><td><Badge s={r.status} /></td>
            <td className="text-right"><button className="rounded-lg border border-indigo-600 px-3 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50" onClick={() => { onSelect(r.record_id); go("work"); }}>Open</button></td></tr>))}</tbody>
      </table></div>
      {!rows.length && !loading && !err && <p className="py-4 text-sm text-slate-500">No records match.</p>}
      <div className="mt-3 flex items-center gap-3 text-sm"><Btn tone="slate" disabled={page === 0 || loading} onClick={() => search(page - 1)}>← Previous</Btn>
        <span className="text-slate-500">Page {page + 1}</span><Btn tone="slate" disabled={rows.length < PAGE || loading} onClick={() => search(page + 1)}>Next →</Btn></div>
    </Card>
  );
}

/* ---------- change marks / workflow ---------- */
function Stepper({ status }) {
  const idx = STAGES.indexOf(status);
  const corr = status === "CorrectionRequested" || status === "CorrectionAuthorized";
  return (
    <div className="my-4">
      <ol className="flex flex-wrap items-center gap-2 text-xs">
        {STAGES.map((s, i) => (<li key={s} className="flex items-center gap-2">
          <span className={`rounded-full px-3 py-1 font-medium ${corr ? (s === "Locked" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-400") : i < idx ? "bg-emerald-100 text-emerald-800" : i === idx ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-400"}`}>{i + 1}. {s}</span>
          {i < STAGES.length - 1 && <span className="text-slate-300">→</span>}</li>))}
      </ol>
      {corr && <p className="mt-2 text-xs font-medium text-rose-700">This final record is in the correction process: {status === "CorrectionRequested" ? "waiting for the exam admin to authorize." : "the teacher may now enter corrected marks, which are reviewed again."}</p>}
    </div>
  );
}
function Workflow({ system, role, rid, go }) {
  const [marks, setMarks] = useState(""), [reason, setReason] = useState(""), [res, setRes] = useState(null), [err, setErr] = useState(""), [rec, setRec] = useState(null), [force, setForce] = useState(false), [busy, setBusy] = useState(false);
  const load = () => rid && api(`/api/${system}/records/${rid}`).then(setRec).catch((e) => setErr(friendly(e)));
  useEffect(() => { setRes(null); setErr(""); setRec(null); load(); }, [rid, system]);
  if (!rid) return <Card title="Change marks"><p className="text-sm text-slate-500">Choose a record first.</p><Btn className="mt-3" onClick={() => go("records")}>Find records</Btn></Card>;
  const run = async (action) => {
    setBusy(true);
    try { setErr(""); setRes(await api(`/api/${system}/records/${rid}/actions/${action}`, { method: "POST", body: { marks: marks || undefined, reason: reason || undefined } })); setMarks(""); setReason(""); await load(); }
    catch (e) { setErr(friendly(e)); setRes(null); await load(); } finally { setBusy(false); }
  };
  const list = Object.entries(ACTIONS).filter(([, a]) => force || a.role === role);
  const why = (a) => (a.role !== role ? `Needs the ${ROLE_NAME[a.role]} role` : rec && !a.from.includes(rec.status) ? `Only when the record is ${a.from.join(" / ")}` : null);
  return (
    <Card title={`Record ${rid}`} hint={`You are working in System ${system.toUpperCase()} (${system === "b" ? "database + blockchain" : "normal database"}).`}>
      {rec && (<>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm"><span>Student <b>{rec.student_id}</b></span><span>{rec.course_id} · {rec.assessment_id}</span>
          <span>Marks <b className="text-lg">{rec.marks_obtained}</b> / {rec.max_marks}</span><Badge s={rec.status} /><span className="text-slate-500">version {rec.version_no}</span></div>
        <Stepper status={rec.status} /></>)}
      <div className="grid gap-3 sm:grid-cols-2"><Input label="New marks (for “Change marks” / corrections)" placeholder="e.g. 44.0" value={marks} onChange={(e) => setMarks(e.target.value)} />
        <Input label="Reason (for reject / correction request)" placeholder="e.g. re-evaluation" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
      <p className="mb-2 mt-4 text-sm font-medium">Actions available to you ({ROLE_NAME[role]})</p>
      <div className="flex flex-wrap gap-2">{list.map(([k, a]) => { const w = why(a); return (
        <Btn key={k} disabled={busy || (!force && !!w)} title={w || a.help} onClick={() => run(k)} tone={a.role === role ? "indigo" : "red"}>{a.label}</Btn>); })}</div>
      {!force && list.every(([, a]) => why(a)) && <p className="mt-2 text-xs text-slate-500">No action is possible for you on this record right now (hover a greyed button to see why).</p>}
      <label className="mt-4 flex items-center gap-2 text-sm"><input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} />
        <span>Try things I should <b>not</b> be allowed to do (security demo — the server must refuse)</span></label>
      {err && <Note>{err}{/^(Blocked|Invalid input)/.test(err) && <><br /><span className="text-xs">This is the rule working — nothing was changed.</span></>}</Note>}
      {res && (<Note tone="green"><p className="font-semibold">Done. New status: {res.status} · marks {res.marks_obtained} · version {res.version_no}</p>
        {res.tx_hash && <p className="mt-1">Saved on the blockchain: transaction <span className="font-mono text-xs">{short(res.tx_hash)}</span> in block {res.block_number}.</p>}
        <p className="mt-1 text-xs">Time taken (ms): total {res.timings_ms.total_ms} — database {res.timings_ms.db_ms}{system === "b" ? `, blockchain check ${res.timings_ms.verify_ms}, wait for blockchain ${res.timings_ms.confirm_ms}` : ""}</p>
        {system === "b" && <Btn tone="green" className="mt-2" onClick={() => go("hist")}>See it in the blockchain trail</Btn>}</Note>)}
    </Card>
  );
}

/* ---------- blockchain trail ---------- */
function History({ system, rid, go }) {
  const [rows, setRows] = useState(null), [err, setErr] = useState("");
  useEffect(() => { setRows(null); setErr(""); if (!rid) return;
    api(system === "b" ? `/api/b/records/${rid}/chain-history` : `/api/a/records/${rid}/history`).then(setRows).catch((e) => setErr(friendly(e))); }, [rid, system]);
  if (!rid) return <Card title="History"><p className="text-sm text-slate-500">Choose a record first.</p><Btn className="mt-3" onClick={() => go("records")}>Find records</Btn></Card>;
  return (
    <Card title={`Trail for ${rid}`} hint={system === "b" ? "Every step is a separate blockchain transaction. Each one stores the fingerprint of the previous step, so the steps are chained: changing the past would break the chain." : "System A keeps a plain history table. It has no fingerprints, so it cannot prove nothing was altered."}>
      {err && <Note>{err}</Note>}
      <ol className="relative ml-3 border-l-2 border-indigo-200 pl-5">
        {(rows || []).map((r) => (
          <li key={r.version_no} className="mb-5">
            <span className="absolute -left-[9px] mt-1 h-4 w-4 rounded-full bg-indigo-600" />
            {system === "b" ? (<div className="text-sm">
              <p className="font-semibold">Step {r.version_no}: {(r.db_action || "").replace(/_/g, " ").toLowerCase()}</p>
              <p className="text-xs text-slate-500">{fmtTime(r.timestamp)} · block {r.block_number ?? "?"} · by account {short(r.actor)}</p>
              <div className="mt-1 grid gap-0.5 text-xs"><span>Transaction ID: <span className="font-mono" title={r.tx_hash}>{short(r.tx_hash)}</span></span>
                <span>Previous fingerprint: <span className="font-mono" title={r.prev_hash}>{short(r.prev_hash)}</span></span>
                <span>This step’s fingerprint: <span className="font-mono" title={r.curr_hash}>{short(r.curr_hash)}</span></span></div></div>)
              : (<div className="text-sm"><p className="font-semibold">Version {r.version_no}: {String(r.action).replace(/_/g, " ").toLowerCase()}</p>
                <p className="text-xs text-slate-500">marks {r.marks_obtained} · {r.status} · by {r.actor} · {String(r.created_at).slice(0, 19)}</p></div>)}
          </li>))}
      </ol>
      {rows && !rows.length && <p className="text-sm text-slate-500">No history yet.</p>}
    </Card>
  );
}

/* ---------- check for tampering ---------- */
function Verify({ system, rid, role, demo, go }) {
  const [v, setV] = useState(null), [err, setErr] = useState(""), [t, setT] = useState(""), [orig, setOrig] = useState(null), [msg, setMsg] = useState("");
  useEffect(() => { setV(null); setErr(""); setMsg(""); setOrig(null); }, [rid, system]);
  if (!rid) return <Card title="Check for tampering"><p className="text-sm text-slate-500">Choose a record first.</p><Btn className="mt-3" onClick={() => go("records")}>Find records</Btn></Card>;
  const check = async () => { try { setErr(""); setV(await api(`/api/b/records/${rid}/verify`)); } catch (e) { setErr(friendly(e)); } };
  const tamper = async (value, restoring = false) => {
    try { setErr("");
      if (!restoring) { const cur = await api(`/api/${system}/records/${rid}`); setOrig(cur.marks_obtained); }
      const r = await api(`/api/${system}/demo/tamper`, { method: "POST", body: { record_id: rid, marks: value } });
      setMsg(restoring ? `Restored the original marks (${r.marks_after}).` : `The database was secretly changed from ${r.marks_before} to ${r.marks_after}. The app, its audit log and the blockchain were NOT told.`);
      if (restoring) setOrig(null);
      if (system === "b") await check(); else setV(null);
    } catch (e) { setErr(friendly(e)); }
  };
  const ok = v?.result === "MATCH";
  const canDemo = demo && role === "EXAM_ADMIN";
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title={`Does ${rid} still match the blockchain?`} hint="Recomputes the record’s fingerprint from the database and compares it with the fingerprint saved on the blockchain.">
        {system === "a" ? <Note tone="amber">System A has no such check — it cannot tell whether the database was changed secretly. Switch to System B (top right) to run the check.</Note> : <Btn onClick={check}>Check this record</Btn>}
        {err && <Note>{err}</Note>}
        {v && (<div className={`mt-4 rounded-xl border-2 p-4 ${ok ? "border-emerald-400 bg-emerald-50" : "border-red-400 bg-red-50"}`}>
          <p className={`text-xl font-bold ${ok ? "text-emerald-800" : "text-red-800"}`}>{ok ? "✔ MATCH — nothing was changed" : "✖ TAMPERING DETECTED"}</p>
          <p className="mt-1 text-sm">{ok ? "The database record equals the version saved on the blockchain." : "The database no longer matches what the blockchain recorded. Someone changed the data outside the normal process."}</p>
          <div className="mt-3 grid gap-2 text-xs"><div><span className="font-medium">Database fingerprint:</span> <span className="break-all font-mono">{v.db_hash}</span></div>
            <div><span className="font-medium">Blockchain fingerprint:</span> <span className="break-all font-mono">{v.chain_hash}</span></div></div>
          <p className="mt-2 text-xs text-slate-600">History intact: {v.history_consistent ? "yes" : `NO (changed steps: ${v.mismatched_versions.join(", ")})`} · checked in {v.verify_ms} ms</p></div>)}
        <p className="mt-4 text-xs text-slate-500">Important: the blockchain <b>detects</b> tampering; it does not <b>prevent</b> someone with database access from making it.</p>
      </Card>
      <Card title="Tamper demo (for the teacher)" hint="Plays the role of an insider who edits the database directly, bypassing the app.">
        {canDemo ? (<ol className="list-decimal space-y-3 pl-5 text-sm">
          <li><b>Check first:</b> press “Check this record” — it should match.</li>
          <li><b>Attack:</b> secretly change the marks in the database.
            <div className="mt-2 flex flex-wrap items-end gap-2"><Input label="New marks (must be within the maximum)" value={t} onChange={(e) => setT(e.target.value)} placeholder="e.g. 19" />
              <Btn tone="red" disabled={!t} onClick={() => tamper(t)}>Secretly change database</Btn></div></li>
          <li><b>Catch it:</b> {system === "b" ? "the check runs automatically and turns red." : "in System A nothing can notice — switch to System B to see it caught."}</li>
          <li><b>Clean up:</b> <Btn tone="green" disabled={orig === null} onClick={() => tamper(orig, true)}>Undo — restore original marks</Btn></li></ol>)
          : <p className="text-sm text-slate-500">Available when the backend runs with DEMO_MODE=1 and you are signed in as the exam admin (admin1).</p>}
        {msg && <Note tone="blue">{msg}</Note>}
      </Card>
    </div>
  );
}

/* ---------- results ---------- */
const TEST_NAME = { T1: "A teacher of another course changes marks", T2: "Marks changed after the record is locked", T3: "Someone edits the database directly", T4: "Someone edits the history table", T5: "Wrong role attempts an action", T6: "A legitimate, approved correction" };
const OUT = { Prevented: "bg-emerald-100 text-emerald-800", Detected: "bg-sky-100 text-sky-800", "Not Detected": "bg-red-100 text-red-800", Allowed: "bg-slate-100 text-slate-700" };
function Results() {
  const [sec, setSec] = useState(null), [perf, setPerf] = useState(null), [err, setErr] = useState("");
  useEffect(() => { api("/api/experiments/security").then(setSec).catch((e) => setErr(friendly(e))); api("/api/experiments/performance").then(setPerf).catch(() => {}); }, []);
  const tests = sec ? [...new Set(sec.results.map((r) => r.test))].sort() : [];
  const get = (t, s) => sec.results.find((r) => r.test === t && r.system === s);
  const maxLat = perf ? Math.max(...perf.rows.map((r) => Number(r.avg_latency_ms))) : 1;
  return (
    <div className="flex flex-col gap-4">
      {err && <Note>{err}</Note>}
      {sec && (<Card title="Security experiments" hint="Six attacks and checks run on both systems. “Prevented” = blocked. “Detected” = the change happened but was caught. “Not Detected” = nobody noticed.">
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left text-xs uppercase text-slate-500"><th className="py-2">Test</th><th>What happens</th><th>System A (normal)</th><th>System B (blockchain)</th></tr></thead>
          <tbody>{tests.map((t) => (<tr key={t} className="border-b align-top"><td className="py-2 font-semibold">{t}</td><td>{TEST_NAME[t] || get(t, "A").description}</td>
            {["A", "B"].map((s) => (<td key={s} className="py-2"><span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${OUT[get(t, s).outcome]}`}>{get(t, s).outcome}</span>
              <details className="mt-1 text-xs text-slate-500"><summary className="cursor-pointer">evidence</summary>{get(t, s).evidence}</details></td>))}</tr>))}</tbody></table></div>
        <Note tone="blue">Key result: both systems stop unauthorized users (T1, T2, T5). Only System B notices secret edits to the database (T3, T4).</Note></Card>)}
      {perf && (<Card title="Speed comparison" hint="Average time for one request, and how many requests per second were handled.">
        {perf.smoke_test_only && <Note tone="amber">Smoke test only (tiny run). Not final results.</Note>}
        <div className="mt-2 space-y-3">{[...new Set(perf.rows.map((r) => r.workload))].map((w) => (
          <div key={w}><p className="text-xs font-medium text-slate-500">{Number(w).toLocaleString()} requests</p>
            {["A", "B"].map((s) => { const r = perf.rows.find((x) => x.workload === w && x.system === s); if (!r) return null; const lat = Number(r.avg_latency_ms);
              return (<div key={s} className="flex items-center gap-2 text-xs"><span className="w-24">{s === "A" ? "System A" : "System B"}</span>
                <div className="h-4 flex-1 rounded bg-slate-100"><div className={`h-4 rounded ${s === "A" ? "bg-sky-500" : "bg-indigo-600"}`} style={{ width: `${Math.max(1, (lat / maxLat) * 100)}%` }} /></div>
                <span className="w-44 text-right">{lat.toFixed(0)} ms · {Number(r.throughput_tps).toFixed(1)} per sec</span></div>); })}</div>))}</div>
        <Note tone="blue">System B takes about 2 seconds per request because each request waits for the blockchain to confirm it (one block every 2 s). That is the price of being able to detect tampering.</Note></Card>)}
    </div>
  );
}

/* ---------- app shell ---------- */
const TABS = [["home", "Home"], ["records", "Find records"], ["work", "Change marks"], ["hist", "Blockchain trail"], ["verify", "Check for tampering"], ["results", "Results"]];
export default function App() {
  const [user, setUser] = useState(null), [tab, setTab] = useState("home"), [system, setSystem] = useState("b"), [rid, setRid] = useState(null), [demo, setDemo] = useState(false);
  const signOut = () => { setToken(null); setUser(null); setTab("home"); setRid(null); setDemo(false); };
  useEffect(() => { setUnauthorizedHandler(signOut); return () => setUnauthorizedHandler(null); }, []);
  useEffect(() => { if (user && user.role !== "STUDENT") api("/api/overview").then((o) => setDemo(o.demo_mode)).catch(() => {}); }, [user]);
  if (!user) return <Login onLogin={setUser} />;
  const tabs = user.role === "STUDENT" ? TABS.filter(([k]) => ["home", "records", "hist"].includes(k)) : TABS;
  return (
    <div className="mx-auto max-w-6xl p-4">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-lg font-bold">Academic Records Prototype</h1><p className="text-xs text-slate-500">Signed in as <b>{user.username}</b> — {ROLE_NAME[user.role]} · <button className="underline" onClick={signOut}>Sign out</button></p></div>
        <div className="flex items-center gap-1 rounded-xl bg-slate-200 p-1 text-sm" title="Choose which system you are looking at">
          {[["a", "System A", "normal database"], ["b", "System B", "database + blockchain"]].map(([k, n, d]) => (
            <button key={k} onClick={() => setSystem(k)} className={`rounded-lg px-3 py-1.5 text-left ${system === k ? "bg-white shadow font-semibold" : "text-slate-600"}`}>{n}<span className="block text-[10px] font-normal text-slate-500">{d}</span></button>))}</div>
      </header>
      <nav className="mb-4 flex flex-wrap gap-1">{tabs.map(([k, l]) => (<button key={k} onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 text-sm ${tab === k ? "bg-indigo-600 text-white" : "bg-white hover:bg-slate-100"}`}>{l}</button>))}</nav>
      {rid && tab !== "records" && tab !== "home" && tab !== "results" && <p className="mb-3 text-sm text-slate-600">Selected record: <span className="font-mono font-semibold">{rid}</span> · <button className="underline" onClick={() => setTab("records")}>choose another</button></p>}
      {tab === "home" && <Home role={user.role} go={setTab} />}
      {tab === "records" && <Records system={system} selected={rid} onSelect={setRid} go={setTab} />}
      {tab === "work" && <Workflow system={system} role={user.role} rid={rid} go={setTab} />}
      {tab === "hist" && <History system={system} rid={rid} go={setTab} />}
      {tab === "verify" && <Verify system={system} rid={rid} role={user.role} demo={demo} go={setTab} />}
      {tab === "results" && <Results />}
    </div>
  );
}
