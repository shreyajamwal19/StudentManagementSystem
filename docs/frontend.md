# Dashboard (React + Vite + Tailwind)

Plain-language research dashboard in `frontend/`. Tabs: Home (idea, live numbers, what to try per role), Find records (filters, status chips, paging),
Change marks (workflow stage bar, only valid actions enabled, a security-demo toggle that lets you try forbidden actions), Blockchain trail (timeline with transaction ids and hash links),
Check for tampering (verify + tamper demo with an Undo button), Results (T1-T6 table with plain explanations and a speed comparison). The System A / System B switch is at the top right.

```bash
# terminal 1: backend (env: PG*, JWT_SECRET, ACCOUNTS_PASSWORD, PSEUDONYM_PEPPER; add DEMO_MODE=1 to enable the tamper demo)
cd backend && uvicorn app.main:app --port 8000
# terminal 2
cd frontend && npm install && npm run dev        # http://localhost:5173 (proxies /api and /auth to :8000; VITE_API overrides)
npm test                                         # 3 render tests with a mocked API
```
Notes: the JWT is kept in memory only. Buttons are only a convenience; permissions are enforced by the backend and the smart contract.
The tamper demo (`POST /api/{a|b}/demo/tamper`) exists only for demonstration, is disabled unless `DEMO_MODE=1`, and requires EXAM_ADMIN.
Sign in with the seeded demo users (`python3 scripts/seed_users.py`), e.g. `fac01`, `moderator1`, `admin1`, `st0001`.
Tested here: production build succeeds and 3 render tests pass; it was not exercised in a real browser in the development sandbox.
