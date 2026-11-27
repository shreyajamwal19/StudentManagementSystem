#!/usr/bin/env python3
"""Find the ACCOUNTS_PASSWORD that unlocks your signer keystores, WITHOUT printing it.
It tries passwords it finds in your shell history (zsh/bash) against secrets/keystore/admin1.json and, if one works,
saves it to secrets/.accounts_password (chmod 600, git-ignored). Usage: find_accounts_password.py [--history FILE] [--keystore-dir DIR]"""
import argparse, json, os, pathlib, re, sys
from eth_account import Account
ROOT = pathlib.Path(__file__).resolve().parent.parent
ap = argparse.ArgumentParser()
ap.add_argument("--history", action="append"); ap.add_argument("--keystore-dir", default=str(ROOT / "secrets/keystore"))
ap.add_argument("--out", default=str(ROOT / "secrets/.accounts_password")); a = ap.parse_args()
home = pathlib.Path.home()
import glob
hist = a.history or ([str(home / ".zsh_history"), str(home / ".bash_history")] + sorted(glob.glob(str(home / ".zsh_sessions" / "*"))))   # macOS keeps one history file per terminal session
ks_file = pathlib.Path(a.keystore_dir) / "admin1.json"
if not ks_file.exists():
    sys.exit(f"Keystore not found: {ks_file}. Run from the project folder, or pass --keystore-dir.")
ks = json.loads(ks_file.read_text())
pat = re.compile(r"""ACCOUNTS_PASSWORD=(?:'([^']*)'|"([^"]*)"|([^\s;&|]+))""")
cands = []
for h in hist:
    p = pathlib.Path(h)
    if not p.exists(): continue
    for line in p.read_text(errors="ignore").splitlines():
        for m in pat.finditer(line):
            single, double, bare = m.groups()
            v = next(g for g in m.groups() if g is not None)
            if not v or v in cands: continue
            if "$" in v and single is None: continue          # unquoted/double-quoted $ would have been expanded by the shell
            cands.append(v)
print(f"Found {len(cands)} candidate password(s) in your shell history; testing (about 1 second each)...")
for v in cands[::-1][:100]:          # newest first
    try:
        Account.decrypt(ks, v)
    except ValueError:
        continue
    out = pathlib.Path(a.out); out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(v); os.chmod(out, 0o600)
    print(f"FOUND. Saved to {out} (not shown here, not committed).")
    sys.exit(0)
print("NOT FOUND in history. You will be asked to type the password when starting the backend."); sys.exit(1)
