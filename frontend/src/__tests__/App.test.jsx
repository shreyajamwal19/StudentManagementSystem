import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import App from "../App.jsx";

const REC = { record_id: "REC000001", student_id: "ST0001", course_id: "CS101", assessment_id: "Quiz1", marks_obtained: 15, max_marks: 20, status: "Locked", version_no: 1 };
const routes = {
  "POST /auth/login": () => ({ access_token: "t", role: "EXAM_ADMIN" }),
  "GET /api/overview": () => ({ status_a: { Locked: 3 }, status_b: { Locked: 3 }, records_anchored: 3, demo_mode: true, chain: { block_number: 9, chain_id: 20260, contract: "0xabc" } }),
  "GET /api/b/records": () => [REC],
  "GET /api/b/records/REC000001": () => REC,
  "GET /api/b/records/REC000001/chain-history": () => [{ version_no: 1, action: 0, db_action: "IMPORT", actor: "0x1234567890abcdef", timestamp: 1700000000, block_number: 7, tx_hash: "0xdeadbeefdeadbeef", prev_hash: "0".repeat(64), curr_hash: "a".repeat(64) }],
  "GET /api/b/records/REC000001/verify": () => ({ result: "INTEGRITY_MISMATCH", db_version: 1, chain_versions: 1, history_consistent: true, mismatched_versions: [], db_hash: "1", chain_hash: "2", verify_ms: 5 }),
};
beforeEach(() => {
  global.fetch = vi.fn(async (url, opts = {}) => {
    const key = `${opts.method || "GET"} ${url.split("?")[0]}`;
    const h = routes[key];
    if (!h) return { ok: false, status: 404, json: async () => ({ detail: `no route ${key}` }) };
    return { ok: true, status: 200, json: async () => h() };
  });
});

async function signIn() {
  render(<App />);
  fireEvent.change(screen.getByPlaceholderText(/fac01/i), { target: { value: "admin1" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "x" } });
  fireEvent.click(screen.getByText("Sign in", { selector: "button" }));
  await screen.findByText(/The idea in one minute/);
}

test("home explains the idea, then records -> workflow -> trail -> mismatch", async () => {
  await signIn();
  expect(await screen.findByText("20260", { exact: false })).toBeTruthy();
  fireEvent.click(screen.getByText("Find records", { selector: "nav button" }));
  fireEvent.click(await screen.findByText("Open"));
  await screen.findByText(/Record REC000001/);
  expect(screen.getByText("Lock (final)")).toBeTruthy();                       // exam admin action is listed
  fireEvent.click(screen.getByText("Blockchain trail", { selector: "nav button" }));
  await screen.findByText(/Step 1: import/);
  fireEvent.click(screen.getByText("Check for tampering", { selector: "nav button" }));
  fireEvent.click(await screen.findByText("Check this record"));
  await screen.findByText(/TAMPERING DETECTED/);
  expect(screen.getByText("Secretly change database")).toBeTruthy();           // demo panel enabled for admin in demo mode
});

test("security demo toggle shows forbidden actions and refusal message is friendly", async () => {
  routes["POST /api/b/records/REC000001/actions/update_marks"] = () => { throw new Error("x"); };
  global.fetch = vi.fn(async (url, opts = {}) => {
    const key = `${opts.method || "GET"} ${url.split("?")[0]}`;
    if (key.endsWith("/actions/update_marks")) return { ok: false, status: 403, json: async () => ({ detail: "Action 'update_marks' requires role FACULTY" }) };
    const h = routes[key]; if (!h) return { ok: false, status: 404, json: async () => ({ detail: "none" }) };
    return { ok: true, status: 200, json: async () => h() };
  });
  await signIn();
  fireEvent.click(screen.getByText("Find records", { selector: "nav button" }));
  fireEvent.click(await screen.findByText("Open"));
  await screen.findByText(/Record REC000001/);
  fireEvent.click(screen.getByLabelText(/Try things I should/));
  fireEvent.click(screen.getByText("Change marks", { selector: "button:not(nav button)" }));
  await screen.findByText(/Blocked: you are not allowed/);
});

test("failed login shows an error and keeps the sign-in form", async () => {
  global.fetch = vi.fn(async () => ({ ok: false, status: 401, json: async () => ({ detail: "Invalid credentials" }) }));
  render(<App />);
  fireEvent.change(screen.getByPlaceholderText(/fac01/i), { target: { value: "x" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "y" } });
  fireEvent.click(screen.getByText("Sign in", { selector: "button" }));
  await waitFor(() => expect(screen.getByText(/Please sign in again/)).toBeTruthy());
});

test("playground: editing one mark flags that block and breaks the chain after it", async () => {
  await signIn();
  fireEvent.change(screen.getByLabelText("Marks for ST0002"), { target: { value: "20" } });
  await screen.findByText(/Block 2 was edited/);
  expect(screen.getByText("Altered")).toBeTruthy();
  expect(screen.getAllByText("Broken by an earlier edit").length).toBe(2);
  fireEvent.click(screen.getByText("Restore marks"));
  await screen.findByText(/All four blocks match/);
});
