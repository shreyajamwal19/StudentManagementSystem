import os
from conftest import pick
def need(d, keys, where):
    missing = [k for k in keys if k not in d]
    assert not missing, f"{where}: missing {missing}; has {sorted(d)}"
def test_ui_contract(client, tok, b_env, db):
    os.environ["DEMO_MODE"] = "1"
    H = tok
    o = client.get("/api/overview", headers=H["admin1"]); assert o.status_code == 200, o.text
    o = o.json(); need(o, ["status_a", "status_b", "records_anchored", "demo_mode", "chain"], "overview"); print("OVERVIEW", {k: o[k] for k in ("records_anchored", "demo_mode", "chain")})
    for s in "ab":
        L = client.get(f"/api/{s}/records?limit=3", headers=H["fac01"]); assert L.status_code == 200, L.text
        need(L.json()[0], ["record_id", "student_id", "course_id", "assessment_id", "marks_obtained", "max_marks", "status", "version_no"], f"list {s}")
        for q in ("student_id=ST0001", "status=Locked", "course_id=CS101&status=Entered"):
            r = client.get(f"/api/{s}/records?{q}&limit=20&offset=0", headers=H["admin1"]); assert r.status_code == 200, (s, q, r.text)
    # full workflow on System B via HTTP, as the UI does it
    rid = b_env.picks[("Entered", "=")][0]
    g = client.get(f"/api/b/records/{rid}", headers=H["fac01"]); need(g.json(), ["record_id", "marks_obtained", "max_marks", "status", "version_no"], "get")
    for who, act, body in [("fac01", "update_marks", {"marks": "7.5"}), ("fac01", "submit", {}), ("mod1", "moderate", {}), ("mod1", "approve", {}), ("admin1", "lock", {})]:
        r = client.post(f"/api/b/records/{rid}/actions/{act}", json=body, headers=H[who]); assert r.status_code == 200, (act, r.status_code, r.text)
        need(r.json(), ["status", "marks_obtained", "version_no", "tx_hash", "block_number", "timings_ms"], act); need(r.json()["timings_ms"], ["total_ms", "db_ms", "verify_ms", "confirm_ms"], act + " timings")
    # submitted record: marks update -> 409, correction request -> 409 (the cases you hit)
    rid2 = b_env.picks[("Submitted", "=")][0]
    for act, body in [("update_marks", {"marks": "5"}), ("request_correction", {"reason": "x"})]:
        r = client.post(f"/api/b/records/{rid2}/actions/{act}", json=body, headers=H["fac01"]); print("SUBMITTED", act, r.status_code, r.text[:120]); assert r.status_code == 409
    for s, ev in (("b", "chain-history"), ("a", "history")):
        h = client.get(f"/api/{s}/records/{rid if s=='b' else pick(db,'Locked','FAC01')}/{ev}", headers=H["admin1"]); assert h.status_code == 200, h.text
        need(h.json()[0], (["version_no", "db_action", "timestamp", "block_number", "actor", "tx_hash", "prev_hash", "curr_hash"] if s == "b" else ["version_no", "action", "marks_obtained", "status", "actor", "created_at"]), f"history {s}")
    v = client.get(f"/api/b/records/{rid}/verify", headers=H["admin1"]).json(); need(v, ["result", "history_consistent", "mismatched_versions", "db_hash", "chain_hash", "verify_ms"], "verify"); assert v["result"] == "MATCH"
    t = client.post("/api/b/demo/tamper", json={"record_id": rid, "marks": "9"}, headers=H["admin1"]); assert t.status_code == 200, t.text; need(t.json(), ["marks_before", "marks_after"], "tamper")
    v = client.get(f"/api/b/records/{rid}/verify", headers=H["admin1"]).json(); assert v["result"] == "INTEGRITY_MISMATCH", v
    client.post("/api/b/demo/tamper", json={"record_id": rid, "marks": t.json()["marks_before"]}, headers=H["admin1"])
    assert client.get(f"/api/b/records/{rid}/verify", headers=H["admin1"]).json()["result"] == "MATCH"
    for e in ("security", "performance"):
        r = client.get(f"/api/experiments/{e}", headers=H["admin1"]); print("EXP", e, r.status_code); assert r.status_code == 200, r.text
        if e == "security": need(r.json()["results"][0], ["test", "system", "description", "outcome", "evidence"], "sec")
        else: need(r.json()["rows"][0], ["workload", "system", "avg_latency_ms", "throughput_tps"], "perf")
    # student: sees only own Locked records
    r = client.get("/api/b/records?limit=5", headers=H["stu1"]); assert r.status_code == 200 and all(x["status"] == "Locked" for x in r.json()), r.text
    r = client.get("/api/overview", headers=H["stu1"]); print("STUDENT overview", r.status_code)
