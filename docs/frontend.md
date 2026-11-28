# Dashboard (React + Vite + Tailwind)

Plain-language research dashboard in `frontend/` (sidebar layout, ink and orchid theme defined in `src/index.css`, Newsreader / Hanken Grotesk / JetBrains Mono fonts loaded from Google Fonts with system fallbacks). Tabs: Home (idea, live numbers, what to try per role), Find records (filters, status chips, paging),
Change marks (workflow stage bar, only valid actions enabled, a security-demo toggle that lets you try forbidden actions), Blockchain trail (timeline with transaction ids and hash links),
Check for tampering (verify + tamper demo with an Undo button), Results (T1-T6 table with plain explanations and a speed comparison). The System A / System B switch is at the top right.

```bash
# terminal 1 (project folder): checks database, blockchain and signer password, then starts the backend with the tamper demo ON
./scripts/start_backend.sh            # DEMO_MODE=0 ./scripts/start_backend.sh to disable the demo
# if it says the signer password is WRONG:
python3 scripts/find_accounts_password.py   # tries passwords from your shell history, never prints them, saves the match to secrets/.accounts_password
# terminal 2
cd frontend && npm install && npm run dev        # http://localhost:5173 (proxies /api and /auth to :8000; VITE_API overrides)
npm test                                         # 3 render tests with a mocked API
```
Notes: the JWT is kept in memory only. Buttons are only a convenience; permissions are enforced by the backend and the smart contract.
The tamper demo (`POST /api/{a|b}/demo/tamper`) exists only for demonstration, is disabled unless `DEMO_MODE=1`, and requires EXAM_ADMIN.
Sign in with the seeded demo users (`python3 scripts/seed_users.py`), e.g. `fac01`, `moderator1`, `admin1`, `st0001`.
Tested here: production build succeeds and 3 render tests pass; it was not exercised in a real browser in the development sandbox.
