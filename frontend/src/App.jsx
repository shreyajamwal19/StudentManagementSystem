import React, { useEffect, useState } from "react";
import { api, login, setToken, setUnauthorizedHandler } from "./api.js";

/* ---------- helpers ---------- */
const short = (h) => (h ? `${h.slice(0, 8)}…${h.slice(-4)}` : "");
const fmtTime = (ts) => (ts ? new Date(ts * 1000).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "time unknown");
const STAGES = ["Entered", "Submitted", "Moderated", "Approved", "Locked"];
const TONE = {
  Entered: "bg-ink-100 text-ink-700", Submitted: "bg-azure-100 text-azure-700", Moderated: "bg-orchid-100 text-orchid-700",
  Approved: "bg-gold-100 text-gold-700", Locked: "bg-seal-100 text-seal-700",
  CorrectionRequested: "bg-alarm-100 text-alarm-700", CorrectionAuthorized: "bg-alarm-100 text-alarm-700",
};
const ROLE_NAME = { FACULTY: "Faculty (teacher)", MODERATOR: "Moderator (reviewer)", EXAM_ADMIN: "Exam admin", STUDENT: "Student" };

// What each action does and who may do it (mirrors the backend rules; the SERVER and the smart contract are what actually enforce them).
const ACTIONS = {
  update_marks: { label: "Change marks", role: "FACULTY", from: ["Entered"], help: "Edit the marks before submitting." },
  submit: { label: "Submit for review", role: "FACULTY", from: ["Entered"], help: "Send the marks to the moderator." },
  moderate: { label: "Mark as reviewed", role: "MODERATOR", from: ["Submitted"], help: "Confirm you have reviewed the submitted marks." },
  approve: { label: "Approve", role: "MODERATOR", from: ["Moderated"], help: "Approve the reviewed marks." },
  reject: { label: "Reject (send back)", role: "MODERATOR", from: ["Moderated"], help: "Return the marks to the teacher. Needs a reason." },
  lock: { label: "Lock (final)", role: "EXAM_ADMIN", from: ["Approved"], help: "Make the marks final." },
  request_correction: { label: "Request a correction", role: "FACULTY", from: ["Locked"], help: "Ask to fix a locked record. Needs a reason." },
  authorize_correction: { label: "Authorize correction", role: "EXAM_ADMIN", from: ["CorrectionRequested"], help: "Allow the teacher to correct the marks." },
  apply_correction: { label: "Enter corrected marks", role: "FACULTY", from: ["CorrectionAuthorized"], help: "Enter the new marks; they go through review again." },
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

/* ---------- icons ---------- */
const P = {
  home: "M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-4.3-4.3",
  edit: "M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z",
  chain: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  out: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
  copy: "M9 9h11v11H9zM5 15V5a1 1 0 0 1 1-1h10",
  check: "M5 12.5l4.5 4.5L19 7",
  left: "M15 6l-6 6 6 6",
  right: "M9 6l6 6-6 6",
};
const Icon = ({ name, className = "size-4" }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}><path d={P[name]} /></svg>
);

/* ---------- building blocks ---------- */
const Card = ({ title, hint, children, className = "", action }) => (
  <section className={`rounded-xl border border-ink-100 bg-white p-5 ${className}`}>
    {(title || action) && (
      <div className="flex items-start justify-between gap-3">
        <div>{title && <h2 className="font-display text-xl font-medium text-ink-900">{title}</h2>}
          {hint && <p className="mb-3 mt-1 max-w-prose text-sm leading-relaxed text-ink-500">{hint}</p>}</div>{action}
      </div>)}
    {children}
  </section>
);
const Btn = ({ tone = "primary", className = "", ...p }) => {
  const c = {
    primary: "bg-orchid-600 text-white hover:bg-orchid-700", ink: "bg-ink-900 text-white hover:bg-ink-700",
    quiet: "border border-ink-200 bg-white text-ink-800 hover:bg-ink-50", danger: "bg-alarm-600 text-white hover:bg-alarm-700",
    ok: "bg-seal-600 text-white hover:bg-seal-700",
  }[tone];
  return <button className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${c} ${className}`} {...p} />;
};
const Input = ({ label, className = "", ...p }) => (
  <label className={`flex flex-col text-sm font-medium text-ink-700 ${className}`}>{label}
    <input className="mt-1 rounded-lg border border-ink-200 bg-white px-3 py-2 text-sm font-normal text-ink-900 placeholder:text-ink-300" {...p} /></label>
);
const Badge = ({ s }) => (
  <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[s] || "bg-ink-100 text-ink-700"}`}><span className="size-1.5 rounded-full bg-current" />{s}</span>
);
const NOTE = { red: "border-alarm-600 bg-alarm-100 text-alarm-700", green: "border-seal-600 bg-seal-100 text-seal-700", amber: "border-gold-700 bg-gold-100 text-gold-700", blue: "border-azure-700 bg-azure-100 text-azure-700" };
const Note = ({ tone = "red", children }) => (
  <div role={tone === "red" ? "alert" : "status"} className={`mt-3 rounded-lg border-l-4 px-4 py-3 text-sm leading-relaxed ${NOTE[tone]}`}>{children}</div>
);
const Empty = ({ title, children }) => (
  <div className="rounded-xl border border-dashed border-ink-200 px-6 py-10 text-center"><p className="font-display text-lg text-ink-800">{title}</p><div className="mt-1 text-sm text-ink-500">{children}</div></div>
);
function Copy({ text }) {
  const [done, setDone] = useState(false);
  if (!text) return null;
  const go = async () => { try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1400); } catch { /* clipboard unavailable */ } };
  return <button onClick={go} className="rounded p-1 text-ink-300 hover:text-ink-700" aria-label="Copy to clipboard" title="Copy"><Icon name={done ? "check" : "copy"} className="size-3.5" /></button>;
}
const Hash = ({ label, value }) => (
  <div className="flex items-center gap-2 text-sm"><span className="w-36 shrink-0 text-ink-500">{label}</span>
    <span className="font-mono text-xs text-ink-800" title={value}>{short(value) || "none"}</span><Copy text={value} /></div>
);
const Mark = ({ size = "size-8" }) => (<span className={`grid ${size} place-items-center rounded-lg bg-orchid-600 text-white`}><Icon name="chain" className="size-1/2" /></span>);

/* ---------- login ---------- */
const DEMO_USERS = [["fac01", "Teacher"], ["moderator1", "Reviewer"], ["admin1", "Exam admin"], ["st0001", "Student"]];
function Login({ onLogin }) {
  const [u, setU] = useState(""), [p, setP] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const go = async () => {
    try { setErr(""); setBusy(true); const r = await login(u.trim(), p); onLogin({ username: u.trim(), role: r.role }); }
    catch (e) { setErr(friendly(e)); } finally { setBusy(false); }
  };
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden flex-col justify-between overflow-hidden hero-glow p-12 text-ink-100 lg:flex">
        <div className="flex items-center gap-3"><Mark size="size-9" /><span className="font-display text-lg">Academic Records</span></div>
        <div>
          <p className="font-display text-5xl font-medium leading-[1.1] text-white">Marks you can prove were never quietly changed.</p>
          <p className="mt-5 max-w-md leading-relaxed text-ink-300">Every mark stays in a normal database. Its fingerprint is written to a Hyperledger Besu blockchain, so a secret edit shows up the next time anyone checks.</p>
        </div>
        <svg viewBox="0 0 520 70" className="w-full max-w-lg text-ink-700" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (<g key={i}><rect x={8 + i * 130} y="12" width="92" height="46" rx="10" />{i < 3 && <path d={`M${100 + i * 130} 35h38`} strokeDasharray="4 4" className="flow" />}</g>))}
          <rect x="398" y="12" width="92" height="46" rx="10" className="text-orchid-600" stroke="currentColor" />
        </svg>
      </div>
      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden"><Mark /><span className="font-display text-lg">Academic Records</span></div>
          <h1 className="font-display text-3xl font-medium">Sign in</h1>
          <p className="mb-6 mt-1 text-sm text-ink-500">Compare a normal database (System A) with a blockchain-protected one (System B).</p>
          <div className="flex flex-col gap-4">
            <Input label="Username" placeholder="fac01, moderator1, admin1 or st0001" autoComplete="username" value={u} onChange={(e) => setU(e.target.value)} />
            <Input label="Password" type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !busy && go()} />
            <Btn onClick={go} disabled={busy || !u || !p}>{busy ? "Signing in…" : "Sign in"}</Btn>
            {err && <Note>{err}</Note>}
          </div>
          <div className="mt-8"><p className="mb-2 text-xs text-ink-500">Demo accounts (tap to fill the username)</p>
            <div className="flex flex-wrap gap-2">{DEMO_USERS.map(([k, n]) => (
              <button key={k} onClick={() => setU(k)} className="rounded-full border border-ink-200 bg-white px-3 py-1 text-xs text-ink-700 hover:border-orchid-600 hover:text-orchid-700">{k}<span className="ml-1.5 text-ink-300">{n}</span></button>))}</div></div>
        </div>
      </div>
    </div>
  );
}

/* ---------- interactive pieces ---------- */
function Count({ n }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (n == null) return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) { setV(n); return undefined; }
    let raf, t0;
    const step = (t) => { if (t0 === undefined) t0 = t; const p = Math.min(1, (t - t0) / 900); setV(Math.round(n * (1 - Math.pow(1 - p, 3)))); if (p < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [n]);
  return <>{v.toLocaleString()}</>;
}

async function sha(text) {
  try {
    const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
  } catch {   // very old browsers / insecure origins: a simple stand-in so the toy still works
    let h = 2166136261; for (const c of text) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16).padStart(8, "0").repeat(8);
  }
}
const SEED = [["ST0001", "CS101", 15], ["ST0002", "CS101", 18], ["ST0003", "CS102", 12], ["ST0004", "CS102", 19]];
async function chainOf(marks) {
  const out = []; let prev = "0".repeat(64);
  for (let i = 0; i < SEED.length; i++) { prev = await sha(`${prev}|${SEED[i][0]}|${SEED[i][1]}|${marks[i]}`); out.push(prev); }
  return out;
}
// A toy chain that runs in the browser (real SHA-256): edit a mark and watch the fingerprints, and every later link, break.
function Playground() {
  const base = SEED.map((r) => r[2]);
  const [marks, setMarks] = useState(base), [cur, setCur] = useState([]), [saved, setSaved] = useState([]);
  useEffect(() => { let live = true; chainOf(base).then((h) => live && setSaved(h)); return () => { live = false; }; }, []);
  useEffect(() => { let live = true; chainOf(marks).then((h) => live && setCur(h)); return () => { live = false; }; }, [marks]);
  const broken = SEED.map((_, i) => !!cur[i] && !!saved[i] && cur[i] !== saved[i]);
  const first = broken.indexOf(true);
  const edit = (i, v) => { const n = Math.max(0, Math.min(20, Number(v))); if (Number.isNaN(n)) return; setMarks(marks.map((m, j) => (j === i ? n : m))); };
  return (
    <Card title="Try breaking the chain" hint="A small blockchain running right here. Change any mark and compare its fingerprint with the saved copy.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {SEED.map(([sid, course], i) => (
          <div key={sid} className={`relative rounded-xl border-2 p-4 transition-colors ${broken[i] ? (i === first ? "border-alarm-600 bg-alarm-100" : "border-gold-700 bg-gold-100") : "border-seal-600 bg-seal-100"}`}>
            {i > 0 && <span className={`absolute -left-3 top-1/2 hidden h-0.5 w-3 lg:block ${broken[i] ? "bg-alarm-600" : "bg-seal-600"}`} aria-hidden="true" />}
            <p className="text-xs font-medium text-ink-700">Block {i + 1}: {sid}, {course}</p>
            <div className="my-2 flex items-baseline gap-1"><input type="number" min="0" max="20" value={marks[i]} onChange={(e) => edit(i, e.target.value)} aria-label={`Marks for ${sid}`} className="w-16 rounded-lg border border-ink-200 bg-white px-2 py-1 font-display text-2xl" /><span className="text-sm text-ink-500">/ 20</span></div>
            <p className="mb-0.5 text-[11px] text-ink-500">Fingerprint now</p>
            {cur[i] && <HashDiff a={cur[i].slice(0, 14)} b={(saved[i] || "").slice(0, 14)} />}
            <p className={`mt-2 text-xs font-semibold ${broken[i] ? (i === first ? "text-alarm-700" : "text-gold-700") : "text-seal-700"}`}>{!broken[i] ? "Matches the saved copy" : i === first ? "Altered" : "Broken by an earlier edit"}</p>
          </div>))}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3"><p role="status" className="flex-1 text-sm text-ink-700">{first < 0 ? "All four blocks match the saved copy. Change a mark to see what happens." : `Block ${first + 1} was edited. Its fingerprint no longer matches, and every block after it breaks too, because each fingerprint includes the one before.`}</p>
        <Btn tone="quiet" disabled={first < 0} onClick={() => setMarks(base)}>Restore marks</Btn></div>
    </Card>
  );
}

/* ---------- home ---------- */
const TRY = {
  FACULTY: ["Open “Find records” and pick an Entered record (try CS101).", "Change the marks, then submit for review.", "Switch on “Try things I should not be allowed to do” and press Approve: the system refuses.", "Open the Blockchain trail to see every step recorded."],
  MODERATOR: ["Find a Submitted record, mark it as reviewed, then approve it.", "Check the Blockchain trail: each step is a separate blockchain transaction."],
  EXAM_ADMIN: ["Find an Approved record and lock it.", "Open “Check for tampering” and verify a record: it should match.", "Use the tamper demo to secretly edit the database, then verify again: the change is caught."],
  STUDENT: ["Open “Find records” to see your own final (Locked) marks.", "Open the Blockchain trail of a record to see its history."],
};
function Home({ role, go }) {
  const [o, setO] = useState(null);
  useEffect(() => { if (role !== "STUDENT") api("/api/overview").then(setO).catch(() => {}); }, [role]);
  const total = o ? Object.values(o.status_b).reduce((a, b) => a + b, 0) : null;
  const live = o?.chain;
  return (
    <div className="flex flex-col gap-5">
      <div className="hero-glow rounded-2xl p-8 text-white md:p-10"><p className="max-w-3xl font-display text-3xl font-medium leading-snug md:text-4xl">Marks live in a database. Their fingerprints live on a blockchain. If the two ever disagree, you know someone changed the data.</p></div>
      <Playground />
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Live numbers">
          {o ? (<dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-5 gap-y-2 text-sm">
            <dt className="text-ink-500">Records stored</dt><dd className="font-display text-2xl"><Count n={total} /></dd>
            <dt className="text-ink-500">On the blockchain</dt><dd className="font-display text-2xl"><Count n={o.records_anchored} /></dd>
            <dt className="text-ink-500">Latest block</dt><dd className="flex items-center gap-2"><span className={`size-2 rounded-full ${live ? "bg-seal-600" : "bg-alarm-600"}`} />{live ? live.block_number : "blockchain not reachable"}</dd>
            <dt className="text-ink-500">Network</dt><dd>{live ? `QBFT, chain ${live.chain_id}` : "none"}</dd></dl>)
            : <p className="text-sm text-ink-500">{role === "STUDENT" ? "Live numbers are not shown to students." : "Loading…"}</p>}
          {o?.demo_mode && <Note tone="amber">Demo mode is on: the exam admin can use the tamper demo.</Note>}
        </Card>
        <Card className="lg:col-span-2" title={`What to try as ${ROLE_NAME[role]}`}>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-ink-700">{TRY[role].map((t) => <li key={t}>{t}</li>)}</ol>
          <div className="mt-5 flex flex-wrap gap-2"><Btn onClick={() => go("records")}>Find records</Btn><Btn tone="quiet" onClick={() => go("results")}>See the experiment results</Btn></div>
        </Card>
      </div>
      <Card title="The idea in one minute">
        <div className="mt-3 grid gap-3 md:grid-cols-3">
          <div className="rounded-lg bg-azure-100 p-4 text-sm leading-relaxed text-ink-800"><b className="font-display text-base">System A, a normal database</b><br />Has logins, roles and an audit log. If someone edits the database directly, nothing notices.</div>
          <div className="rounded-lg bg-orchid-50 p-4 text-sm leading-relaxed text-ink-800"><b className="font-display text-base">System B, database plus blockchain</b><br />Same rules, and every change is also recorded on a Hyperledger Besu blockchain. A later check compares the two.</div>
          <div className="rounded-lg bg-seal-100 p-4 text-sm leading-relaxed text-ink-800"><b className="font-display text-base">What it proves</b><br />The blockchain does not stop someone editing the database. It makes the edit <u>detectable</u>, at the cost of waiting for the blockchain.</div>
        </div>
        <dl className="mt-6 grid gap-x-8 gap-y-3 text-sm md:grid-cols-2">
          {[["Hash (fingerprint)", "A short code computed from a record. Change one digit of the marks and the code changes completely."], ["Anchored", "The record’s fingerprint has been saved on the blockchain."],
            ["Block and transaction", "A transaction is one saved action; blocks are the batches of transactions that make up the chain."], ["Tampering", "Secretly changing data, for example editing the database directly instead of using the app."]].map(([t, d]) => (
            <div key={t}><dt className="font-semibold text-ink-800">{t}</dt><dd className="text-ink-500">{d}</dd></div>))}
        </dl>
      </Card>
    </div>
  );
}

/* ---------- find records ---------- */
function Records({ system, selected, onSelect, go }) {
  const blank = { student_id: "", course_id: "", status: "" };
  const [q, setQ] = useState(blank), [rows, setRows] = useState([]), [err, setErr] = useState(""), [page, setPage] = useState(0), [loading, setLoading] = useState(false), [searched, setSearched] = useState(false);
  const PAGE = 20;
  const search = async (p = 0, qq = q) => {
    try {
      setErr(""); setLoading(true);
      const params = new URLSearchParams({ limit: String(PAGE), offset: String(p * PAGE), ...Object.fromEntries(Object.entries(qq).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()])) });
      setRows(await api(`/api/${system}/records?${params}`)); setPage(p); setSearched(true);
    } catch (e) { setErr(friendly(e)); } finally { setLoading(false); }
  };
  useEffect(() => { search(0, q); }, [system]);
  const chip = (s) => { const n = { ...q, status: s }; setQ(n); search(0, n); };
  const clear = () => { setQ(blank); search(0, blank); };
  const filtered = q.student_id || q.course_id || q.status;
  return (
    <Card>
      <div className="flex flex-wrap items-end gap-3" onKeyDown={(e) => e.key === "Enter" && search(0)}>
        <Input label="Student ID" placeholder="ST0001" value={q.student_id} onChange={(e) => setQ({ ...q, student_id: e.target.value })} />
        <Input label="Course" placeholder="CS101" value={q.course_id} onChange={(e) => setQ({ ...q, course_id: e.target.value })} />
        <Btn onClick={() => search(0)} disabled={loading}><Icon name="search" />Search</Btn>
        {filtered && <Btn tone="quiet" onClick={clear}>Clear filters</Btn>}
      </div>
      <div className="mb-4 mt-4 flex flex-wrap items-center gap-1.5 text-xs" role="group" aria-label="Filter by status"><span className="mr-1 text-ink-500">Status</span>
        {["", ...STAGES].map((s) => (<button key={s} aria-pressed={q.status === s} onClick={() => chip(s)} className={`rounded-full border px-3 py-1 font-medium ${q.status === s ? "border-ink-900 bg-ink-900 text-white" : "border-ink-200 bg-white text-ink-700 hover:bg-ink-50"}`}>{s || "All"}</button>))}</div>
      {err && <Note>{err}</Note>}
      {loading && !rows.length ? (<div className="space-y-2" aria-busy="true">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-10 animate-pulse rounded-lg bg-ink-100" />)}</div>)
        : rows.length > 0 ? (<div className="overflow-x-auto"><table className="w-full min-w-[40rem] text-sm">
          <thead><tr className="border-b border-ink-100 text-left text-xs font-medium text-ink-500"><th className="py-2 pr-3">Record</th><th className="pr-3">Student</th><th className="pr-3">Course</th><th className="pr-3">Assessment</th><th className="pr-3">Marks</th><th className="pr-3">Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>{rows.map((r) => (
            <tr key={r.record_id} onClick={() => { onSelect(r.record_id); go("work"); }} className={`cursor-pointer border-b border-ink-50 ${selected === r.record_id ? "bg-orchid-50" : "hover:bg-ink-50"}`}>
              <td className="py-2.5 pr-3 font-mono text-xs text-ink-700">{r.record_id}</td><td className="pr-3">{r.student_id}</td><td className="pr-3">{r.course_id}</td><td className="pr-3">{r.assessment_id}</td>
              <td className="pr-3"><span className="font-semibold">{r.marks_obtained}</span><span className="text-ink-300"> / {r.max_marks}</span></td><td className="pr-3"><Badge s={r.status} /></td>
              <td className="text-right"><button className="rounded-lg border border-ink-200 px-3 py-1 text-xs font-semibold text-ink-800 hover:border-orchid-600 hover:text-orchid-700">Open</button></td></tr>))}</tbody></table></div>)
        : searched && !err && (<Empty title="No records match">{filtered ? <>Try a different filter, or <button className="font-medium text-orchid-700 underline" onClick={clear}>clear all filters</button>.</> : "There are no records you can see in this system."}</Empty>)}
      {rows.length > 0 && (<div className="mt-4 flex items-center gap-3 text-sm"><Btn tone="quiet" disabled={page === 0 || loading} onClick={() => search(page - 1)}><Icon name="left" />Previous</Btn>
        <span className="text-ink-500">Page {page + 1}</span><Btn tone="quiet" disabled={rows.length < PAGE || loading} onClick={() => search(page + 1)}>Next<Icon name="right" /></Btn></div>)}
    </Card>
  );
}

/* ---------- change marks / workflow ---------- */
function Stepper({ status }) {
  const idx = STAGES.indexOf(status);
  const corr = status === "CorrectionRequested" || status === "CorrectionAuthorized";
  return (
    <div className="my-5">
      <ol className="flex items-center overflow-x-auto pb-1" aria-label="Workflow progress">
        {STAGES.map((s, i) => {
          const done = corr ? true : i < idx, now = !corr && i === idx;
          return (<li key={s} className="flex flex-1 items-center last:flex-none" aria-current={now ? "step" : undefined}>
            <span className="flex flex-col items-center gap-1.5">
              <span className={`grid size-8 place-items-center rounded-full border-2 text-xs font-bold ${now ? "border-orchid-600 bg-orchid-600 text-white" : done ? "border-seal-600 bg-seal-600 text-white" : "border-ink-200 bg-white text-ink-300"}`}>{done ? <Icon name="check" className="size-4" /> : i + 1}</span>
              <span className={`text-xs ${now ? "font-semibold text-ink-900" : "text-ink-500"}`}>{s}</span></span>
            {i < STAGES.length - 1 && <span className={`mx-2 mb-5 h-0.5 min-w-4 flex-1 ${done && (corr || i + 1 <= idx) ? "bg-seal-600" : "bg-ink-100"}`} />}</li>);
        })}
      </ol>
      {corr && <Note tone="amber">This final record is in the correction process: {status === "CorrectionRequested" ? "waiting for the exam admin to authorize." : "the teacher may now enter corrected marks, which are reviewed again."}</Note>}
    </div>
  );
}
function Workflow({ system, role, rid, go }) {
  const [marks, setMarks] = useState(""), [reason, setReason] = useState(""), [res, setRes] = useState(null), [err, setErr] = useState(""), [rec, setRec] = useState(null), [force, setForce] = useState(false), [busy, setBusy] = useState(false);
  const load = () => rid && api(`/api/${system}/records/${rid}`).then(setRec).catch((e) => setErr(friendly(e)));
  useEffect(() => { setRes(null); setErr(""); setRec(null); setMarks(""); setReason(""); load(); }, [rid, system]);
  if (!rid) return <Card><Empty title="No record selected"><p>Choose a record to see where it is in the workflow.</p><Btn className="mt-4" onClick={() => go("records")}>Find records</Btn></Empty></Card>;
  const run = async (action) => {
    setBusy(true);
    try { setErr(""); setRes(await api(`/api/${system}/records/${rid}/actions/${action}`, { method: "POST", body: { marks: marks || undefined, reason: reason || undefined } })); setMarks(""); setReason(""); await load(); }
    catch (e) { setErr(friendly(e)); setRes(null); await load(); } finally { setBusy(false); }
  };
  const list = Object.entries(ACTIONS).filter(([, a]) => force || a.role === role);
  const why = (a) => (a.role !== role ? `Needs the ${ROLE_NAME[a.role]} role` : rec && !a.from.includes(rec.status) ? `Only when the record is ${a.from.join(" or ")}` : null);
  const nothing = !force && list.every(([, a]) => why(a));
  return (
    <Card title={`Record ${rid}`} hint={`You are working in System ${system.toUpperCase()}, the ${system === "b" ? "database with blockchain" : "normal database"}.`}>
      {rec && (<>
        <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
          <div><p className="text-xs text-ink-500">Marks</p><p className="font-display text-4xl font-medium leading-none">{rec.marks_obtained}<span className="text-xl text-ink-300"> / {rec.max_marks}</span></p></div>
          <div><p className="text-xs text-ink-500">Student</p><p className="font-semibold">{rec.student_id}</p></div>
          <div><p className="text-xs text-ink-500">Course and assessment</p><p className="font-semibold">{rec.course_id}, {rec.assessment_id}</p></div>
          <div><p className="text-xs text-ink-500">Version</p><p className="font-semibold">{rec.version_no}</p></div>
          <Badge s={rec.status} /></div>
        <Stepper status={rec.status} /></>)}
      <div className="grid gap-3 sm:grid-cols-2"><Input label="New marks (for Change marks and corrections)" placeholder="e.g. 44.0" inputMode="decimal" value={marks} onChange={(e) => setMarks(e.target.value)} />
        <Input label="Reason (for reject and correction requests)" placeholder="e.g. re-evaluation" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
      <h3 className="mb-2 mt-6 font-display text-lg font-medium">Actions available to you ({ROLE_NAME[role]})</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{list.map(([k, a]) => { const w = why(a); const mine = a.role === role; return (
        <div key={k} className={`flex flex-col gap-1.5 rounded-lg border p-3 ${w ? "border-ink-100 bg-ink-50" : "border-ink-200 bg-white transition hover:-translate-y-0.5 hover:border-orchid-600"}`}>
          <Btn disabled={busy || (!force && !!w)} title={w || a.help} onClick={() => run(k)} tone={mine ? "primary" : "danger"}>{a.label}</Btn>
          <p className="text-xs leading-snug text-ink-500">{w || a.help}</p></div>); })}</div>
      {nothing && <p className="mt-3 text-sm text-ink-500">No action is possible for you on this record right now. Each greyed action says why.</p>}
      <label className="mt-5 flex cursor-pointer items-center gap-2 text-sm text-ink-700"><input type="checkbox" className="size-4 accent-orchid-600" checked={force} onChange={(e) => setForce(e.target.checked)} />
        <span>Try things I should <b>not</b> be allowed to do (security demo, the server must refuse)</span></label>
      {err && <Note>{err}{/^(Blocked|Invalid input)/.test(err) && <><br /><span className="text-xs">This is the rule working. Nothing was changed.</span></>}</Note>}
      {res && (<Note tone="green"><p className="font-semibold">Done. New status: {res.status}, marks {res.marks_obtained}, version {res.version_no}.</p>
        {res.tx_hash && <p className="mt-1">Saved on the blockchain: transaction <span className="font-mono text-xs">{short(res.tx_hash)}</span> in block {res.block_number}.</p>}
        <p className="mt-1 text-xs">Time taken (ms): total {res.timings_ms.total_ms}, database {res.timings_ms.db_ms}{system === "b" ? `, blockchain check ${res.timings_ms.verify_ms}, wait for blockchain ${res.timings_ms.confirm_ms}` : ""}</p>
        {system === "b" && <Btn tone="ok" className="mt-3" onClick={() => go("hist")}>See it in the blockchain trail</Btn>}</Note>)}
    </Card>
  );
}

/* ---------- blockchain trail ---------- */
function History({ system, rid, go }) {
  const [rows, setRows] = useState(null), [err, setErr] = useState("");
  useEffect(() => { setRows(null); setErr(""); if (!rid) return;
    api(system === "b" ? `/api/b/records/${rid}/chain-history` : `/api/a/records/${rid}/history`).then(setRows).catch((e) => setErr(friendly(e))); }, [rid, system]);
  if (!rid) return <Card><Empty title="No record selected"><p>Choose a record to see its history.</p><Btn className="mt-4" onClick={() => go("records")}>Find records</Btn></Empty></Card>;
  return (
    <Card title={`Trail for ${rid}`} hint={system === "b" ? "Every step is a separate blockchain transaction. Each one stores the fingerprint of the step before it, so the steps are chained: changing the past would break the chain." : "System A keeps a plain history table. It has no fingerprints, so it cannot prove nothing was altered."}>
      {err && <Note>{err}</Note>}
      {!rows && !err && <div className="space-y-3" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-20 animate-pulse rounded-lg bg-ink-100" />)}</div>}
      <ol className="mt-2">
        {(rows || []).map((r, i) => (
          <li key={r.version_no} className="rise relative flex gap-4 pb-6 last:pb-0" style={{ "--i": i }}>
            {i < rows.length - 1 && <span className="absolute left-[15px] top-8 h-[calc(100%-2rem)] w-0.5 bg-ink-200" aria-hidden="true" />}
            <span className="relative z-10 grid size-8 shrink-0 place-items-center rounded-full bg-ink-900 text-xs font-bold text-white">{r.version_no}</span>
            {system === "b" ? (
              <div className="flex-1 rounded-lg border border-ink-100 p-4">
                <p className="font-semibold capitalize">Step {r.version_no}: {(r.db_action || "").replace(/_/g, " ").toLowerCase()}</p>
                <p className="mb-2 text-xs text-ink-500">{fmtTime(r.timestamp)}, block {r.block_number ?? "unknown"}, account {short(r.actor)}</p>
                <div className="space-y-1"><Hash label="Transaction ID" value={r.tx_hash} /><Hash label="Previous fingerprint" value={r.prev_hash} /><Hash label="This step’s fingerprint" value={r.curr_hash} /></div>
              </div>)
              : (<div className="flex-1 rounded-lg border border-ink-100 p-4"><p className="font-semibold capitalize">Version {r.version_no}: {String(r.action).replace(/_/g, " ").toLowerCase()}</p>
                <p className="text-xs text-ink-500">Marks {r.marks_obtained}, {r.status}, by {r.actor}, {String(r.created_at).slice(0, 16).replace("T", " ")}</p></div>)}
          </li>))}
      </ol>
      {rows && !rows.length && <Empty title="No history yet">This record has not been changed since it was imported.</Empty>}
    </Card>
  );
}

/* ---------- check for tampering ---------- */
const Seal = ({ ok }) => {
  const c = ok ? "#1e8e6a" : "#d1344f";
  return (
    <svg viewBox="0 0 96 96" className={`${ok ? "seal-in" : "seal-bad"} size-24 shrink-0`} role="img" aria-label={ok ? "Record intact" : "Record altered"}>
      <circle cx="48" cy="48" r="44" fill="none" stroke={c} strokeWidth="3" strokeDasharray={ok ? "0" : "7 6"} />
      <circle cx="48" cy="48" r="35" fill={ok ? "#ddf3ea" : "#fbe4e8"} />
      <path d={ok ? "M32 49l10 10 22-24" : "M34 34l28 28M62 34L34 62"} fill="none" stroke={c} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};
const HashDiff = ({ a = "", b = "" }) => (
  <span className="break-all font-mono text-xs leading-relaxed">{[...a].map((ch, i) => <span key={i} className={ch !== b[i] ? "rounded-sm bg-alarm-100 font-semibold text-alarm-700" : "text-ink-700"}>{ch}</span>)}</span>
);
function Verify({ system, rid, role, demo, go }) {
  const [v, setV] = useState(null), [err, setErr] = useState(""), [t, setT] = useState(""), [orig, setOrig] = useState(null), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { setV(null); setErr(""); setMsg(""); setOrig(null); }, [rid, system]);
  if (!rid) return <Card><Empty title="No record selected"><p>Choose a record to check it against the blockchain.</p><Btn className="mt-4" onClick={() => go("records")}>Find records</Btn></Empty></Card>;
  const check = async () => { try { setErr(""); setBusy(true); setV(await api(`/api/b/records/${rid}/verify`)); } catch (e) { setErr(friendly(e)); } finally { setBusy(false); } };
  const tamper = async (value, restoring = false) => {
    try { setErr("");
      if (!restoring) { const cur = await api(`/api/${system}/records/${rid}`); setOrig(cur.marks_obtained); }
      const r = await api(`/api/${system}/demo/tamper`, { method: "POST", body: { record_id: rid, marks: value } });
      setMsg(restoring ? `Restored the original marks (${r.marks_after}).` : `The database was secretly changed from ${r.marks_before} to ${r.marks_after}. The app, its audit log and the blockchain were not told.`);
      if (restoring) setOrig(null);
      if (system === "b") await check(); else setV(null);
    } catch (e) { setErr(friendly(e)); }
  };
  const ok = v?.result === "MATCH";
  const canDemo = demo && role === "EXAM_ADMIN";
  return (
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card title={`Does ${rid} still match the blockchain?`} hint="Recomputes the record’s fingerprint from the database and compares it with the fingerprint saved on the blockchain.">
        {system === "a" ? <Note tone="amber">System A has no such check, so it cannot tell whether the database was changed secretly. Switch to System B to run the check.</Note> : <Btn onClick={check} disabled={busy}><Icon name="shield" />{busy ? "Checking…" : "Check this record"}</Btn>}
        {err && <Note>{err}</Note>}
        {v && (<div key={v.verify_ms + v.result} className={`mt-5 rounded-xl border-2 p-5 ${ok ? "border-seal-600 bg-seal-100" : "border-alarm-600 bg-alarm-100"}`}>
          <div className="flex items-center gap-4"><Seal ok={ok} />
            <div><p className={`font-display text-2xl font-semibold ${ok ? "text-seal-700" : "text-alarm-700"}`}>{ok ? "MATCH: nothing was changed" : "TAMPERING DETECTED"}</p>
              <p className="mt-1 text-sm leading-relaxed text-ink-800">{ok ? "The database record equals the version saved on the blockchain." : "The database no longer matches what the blockchain recorded. Someone changed the data outside the normal process."}</p></div></div>
          <div className="mt-4 space-y-3 rounded-lg bg-white p-3">
            <div><p className="mb-0.5 text-xs font-medium text-ink-500">Database fingerprint</p>{ok ? <span className="break-all font-mono text-xs text-ink-700">{v.db_hash}</span> : <HashDiff a={v.db_hash} b={v.chain_hash} />}</div>
            <div><p className="mb-0.5 text-xs font-medium text-ink-500">Blockchain fingerprint</p>{ok ? <span className="break-all font-mono text-xs text-ink-700">{v.chain_hash}</span> : <HashDiff a={v.chain_hash} b={v.db_hash} />}</div></div>
          <p className="mt-3 text-xs text-ink-700">History intact: {v.history_consistent ? "yes" : `no (changed steps: ${v.mismatched_versions.join(", ")})`}. Checked in {v.verify_ms} ms.</p></div>)}
        <p className="mt-5 text-xs leading-relaxed text-ink-500">The blockchain <b>detects</b> tampering. It does not <b>prevent</b> someone with database access from making it.</p>
      </Card>
      <Card title="Tamper demo" hint="Plays an insider who edits the database directly, bypassing the app.">
        {canDemo ? (<ol className="list-decimal space-y-4 pl-5 text-sm leading-relaxed">
          <li><b>Check first.</b> Press “Check this record”. It should match.</li>
          <li><b>Attack.</b> Secretly change the marks in the database.
            <div className="mt-2 flex flex-wrap items-end gap-2"><Input label="New marks (within the maximum)" value={t} onChange={(e) => setT(e.target.value)} placeholder="e.g. 19" inputMode="decimal" />
              <Btn tone="danger" disabled={!t} onClick={() => tamper(t)}>Secretly change database</Btn></div></li>
          <li><b>Catch it.</b> {system === "b" ? "The check runs automatically and turns red." : "System A cannot notice. Switch to System B to see it caught."}</li>
          <li><b>Clean up.</b> <Btn tone="ok" className="ml-1" disabled={orig === null} onClick={() => tamper(orig, true)}>Undo and restore original marks</Btn></li></ol>)
          : <p className="text-sm leading-relaxed text-ink-500">Available when the backend runs with DEMO_MODE=1 and you are signed in as the exam admin (admin1).</p>}
        {msg && <Note tone="blue">{msg}</Note>}
      </Card>
    </div>
  );
}

/* ---------- results ---------- */
const TEST_NAME = { T1: "A teacher of another course changes marks", T2: "Marks changed after the record is locked", T3: "Someone edits the database directly", T4: "Someone edits the history table", T5: "Wrong role attempts an action", T6: "A legitimate, approved correction" };
const OUT = { Prevented: "bg-seal-100 text-seal-700", Detected: "bg-azure-100 text-azure-700", "Not Detected": "bg-alarm-100 text-alarm-700", Allowed: "bg-ink-100 text-ink-700" };
function Results() {
  const [sec, setSec] = useState(null), [perf, setPerf] = useState(null), [err, setErr] = useState("");
  useEffect(() => { api("/api/experiments/security").then(setSec).catch((e) => setErr(friendly(e))); api("/api/experiments/performance").then(setPerf).catch(() => {}); }, []);
  const tests = sec ? [...new Set(sec.results.map((r) => r.test))].sort() : [];
  const get = (t, s) => sec.results.find((r) => r.test === t && r.system === s);
  const maxLat = perf ? Math.max(...perf.rows.map((r) => Number(r.avg_latency_ms))) : 1;
  return (
    <div className="flex flex-col gap-5">
      {err && <Note>{err}</Note>}
      {!sec && !err && <div className="h-48 animate-pulse rounded-xl bg-ink-100" aria-busy="true" />}
      {sec && (<Card title="Security experiments" hint="Six attacks and checks run on both systems. Prevented means blocked. Detected means the change happened but was caught. Not Detected means nobody noticed.">
        <div className="overflow-x-auto"><table className="w-full min-w-[42rem] text-sm"><thead><tr className="border-b border-ink-100 text-left text-xs font-medium text-ink-500"><th className="py-2 pr-3">Test</th><th className="pr-3">What happens</th><th className="pr-3">System A (normal)</th><th>System B (blockchain)</th></tr></thead>
          <tbody>{tests.map((t) => (<tr key={t} className="border-b border-ink-50 align-top"><td className="py-3 pr-3 font-display text-lg">{t}</td><td className="pr-3 pt-3.5">{TEST_NAME[t] || get(t, "A").description}</td>
            {["A", "B"].map((s) => (<td key={s} className="py-3 pr-3"><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${OUT[get(t, s).outcome] || "bg-ink-100"}`}>{get(t, s).outcome}</span>
              <details className="mt-1.5 text-xs text-ink-500"><summary className="cursor-pointer">Evidence</summary>{get(t, s).evidence}</details></td>))}</tr>))}</tbody></table></div>
        <Note tone="blue">Both systems stop unauthorized users (T1, T2, T5). Only System B notices secret edits to the database (T3, T4).</Note></Card>)}
      {perf && (<Card title="Speed comparison" hint="Average time for one request, and how many requests per second were handled.">
        {perf.smoke_test_only && <Note tone="amber">Smoke test only (tiny run). Not final results.</Note>}
        <div className="mt-3 space-y-4">{[...new Set(perf.rows.map((r) => r.workload))].map((w) => (
          <div key={w}><p className="mb-1 text-xs font-medium text-ink-500">{Number(w).toLocaleString()} requests</p>
            {["A", "B"].map((s) => { const r = perf.rows.find((x) => x.workload === w && x.system === s); if (!r) return null; const lat = Number(r.avg_latency_ms);
              return (<div key={s} className="flex items-center gap-3 py-0.5 text-xs"><span className="w-16 shrink-0">System {s}</span>
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-ink-100"><div className={`h-3 rounded-full ${s === "A" ? "bg-azure-700" : "bg-orchid-600"}`} style={{ width: `${Math.max(1, (lat / maxLat) * 100)}%` }} /></div>
                <span className="w-40 shrink-0 text-right text-ink-700">{lat.toFixed(0)} ms, {Number(r.throughput_tps).toFixed(1)} per sec</span></div>); })}</div>))}</div>
        <Note tone="blue">System B takes about 2 seconds per request because each request waits for the blockchain to confirm it (one block every 2 seconds). That is the price of being able to detect tampering.</Note></Card>)}
    </div>
  );
}

/* ---------- app shell ---------- */
const TABS = [["home", "Home", "home"], ["records", "Find records", "search"], ["work", "Change marks", "edit"], ["hist", "Blockchain trail", "chain"], ["verify", "Check for tampering", "shield"], ["results", "Results", "chart"]];
const SUB = { home: "How this prototype protects academic marks", records: "Pick a record to work with. Teachers see only their own course; students see only their own final marks.", work: "Move a record through review, approval and locking.", hist: "Every recorded step for the selected record.", verify: "Compare the database with the blockchain.", results: "Security and speed experiments for both systems." };
export default function App() {
  const [user, setUser] = useState(null), [tab, setTab] = useState("home"), [system, setSystem] = useState("b"), [rid, setRid] = useState(null), [demo, setDemo] = useState(false);
  const signOut = () => { setToken(null); setUser(null); setTab("home"); setRid(null); setDemo(false); };
  useEffect(() => { setUnauthorizedHandler(signOut); return () => setUnauthorizedHandler(null); }, []);
  useEffect(() => { if (user && user.role !== "STUDENT") api("/api/overview").then((o) => setDemo(o.demo_mode)).catch(() => {}); }, [user]);
  if (!user) return <Login onLogin={setUser} />;
  const tabs = user.role === "STUDENT" ? TABS.filter(([k]) => ["home", "records", "hist"].includes(k)) : TABS;
  const title = TABS.find(([k]) => k === tab)[1];
  return (
    <div className="min-h-screen md:grid md:grid-cols-[16rem_1fr]">
      <aside className="flex items-center justify-between gap-3 side-glow px-4 py-3 text-ink-100 md:sticky md:top-0 md:h-screen md:flex-col md:items-stretch md:justify-start md:px-4 md:py-6">
        <div className="flex items-center gap-2.5 md:px-2"><Mark /><span className="font-display text-lg leading-tight text-white">Academic Records</span></div>
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t border-ink-700 bg-ink-900 px-1 pb-[env(safe-area-inset-bottom)] md:static md:mt-8 md:flex-col md:justify-start md:gap-1 md:border-0 md:bg-transparent md:p-0">
          {tabs.map(([k, l, ic]) => (<button key={k} onClick={() => setTab(k)} aria-current={tab === k ? "page" : undefined}
            className={`flex flex-1 flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] font-medium md:flex-none md:flex-row md:gap-3 md:px-3 md:py-2.5 md:text-sm ${tab === k ? "bg-ink-800 text-white md:border-l-2 md:border-orchid-600" : "text-ink-300 hover:bg-ink-800 hover:text-white"}`}>
            <Icon name={ic} className="size-5 md:size-4" />{l}</button>))}
        </nav>
        <div className="flex items-center gap-3 md:mt-auto md:border-t md:border-ink-700 md:px-2 md:pt-4">
          <div className="hidden min-w-0 flex-1 md:block"><p className="truncate text-sm font-semibold text-white">{user.username}</p><p className="truncate text-xs text-ink-300">{ROLE_NAME[user.role]}</p></div>
          <button onClick={signOut} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-ink-300 hover:bg-ink-800 hover:text-white"><Icon name="out" />Sign out</button>
        </div>
      </aside>
      <main className="min-w-0 px-4 pb-28 pt-6 md:px-8 md:pb-10 md:pt-8">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div><h1 className="font-display text-3xl font-medium">{title}</h1><p className="mt-1 max-w-xl text-sm text-ink-500">{SUB[tab]}</p>
            {rid && !["records", "home", "results"].includes(tab) && <p className="mt-2 text-sm text-ink-700">Selected record <span className="rounded bg-ink-100 px-1.5 py-0.5 font-mono text-xs font-medium">{rid}</span> <button className="ml-1 text-orchid-700 underline" onClick={() => setTab("records")}>choose another</button></p>}</div>
          <div className="flex gap-1 rounded-xl bg-ink-100 p-1 text-sm" role="group" aria-label="Choose which system you are looking at">
            {[["a", "System A", "normal database"], ["b", "System B", "database + blockchain"]].map(([k, n, d]) => (
              <button key={k} aria-pressed={system === k} onClick={() => setSystem(k)} className={`rounded-lg px-3 py-1.5 text-left ${system === k ? "bg-white font-semibold text-ink-900" : "text-ink-500 hover:text-ink-900"}`}>{n}<span className="block text-[11px] font-normal text-ink-500">{d}</span></button>))}</div>
        </header>
        <div key={tab} className="page-in">
        {tab === "home" && <Home role={user.role} go={setTab} />}
        {tab === "records" && <Records system={system} selected={rid} onSelect={setRid} go={setTab} />}
        {tab === "work" && <Workflow system={system} role={user.role} rid={rid} go={setTab} />}
        {tab === "hist" && <History system={system} rid={rid} go={setTab} />}
        {tab === "verify" && <Verify system={system} rid={rid} role={user.role} demo={demo} go={setTab} />}
        {tab === "results" && <Results />}
        </div>
      </main>
    </div>
  );
}
