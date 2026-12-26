#!/usr/bin/env python3
"""Fail if the one-theme rule or button wiring breaks."""
import pathlib
import re
import sys

root = pathlib.Path(__file__).resolve().parents[1]
html = (root / "public/index.html").read_text()
app = (root / "public/app.js").read_text()
# Handlers may live in a sibling module loaded by index.html
# (e.g. vault-link.mjs wires #vaultLinkDownload), so scan them all.
handlers = "\n".join(
    p.read_text() for p in sorted((root / "public").glob("*.js"))
    ) + "\n" + "\n".join(
    p.read_text() for p in sorted((root / "public").glob("*.mjs")))
css_files = sorted((root / "public").glob("*.css"))
problems = []

if len(css_files) != 1:
    problems.append(f"expected exactly 1 theme css, found {len(css_files)}")
if "styles.css" not in html:
    problems.append("index.html does not load the shared theme")
if re.search(r"\sstyle\s*=", html):
    problems.append("inline style found in index.html")
if "<style" in html:
    problems.append("style block found in index.html")
if 'name="viewport"' not in html:
    problems.append("phone viewport meta missing")
# Fresh 96 approval fetch (share/export/delete) must not be CSP-blocked.
if "connect-src" not in html or "https://msr4096.com" not in html:
    problems.append("CSP connect-src missing https://msr4096.com (96 approval would be blocked)")
# Live-notes-only UI: dead recording handlers/IDs must not return.
for dead in ("recordBtn", "whisperBtn", "audioFile", "whisperState"):
    if dead in html or dead in app:
        problems.append(f"dead recording element {dead} present")

button_ids = re.findall(r'<button[^>]+id="([^"]+)"', html)
for bid in button_ids:
    if f'$("{bid}")' not in handlers and f"getElementById(\"{bid}\")" not in handlers:
        problems.append(f"button #{bid} has no handler in public scripts")

if problems:
    print("FAIL theme/button check:")
    for p in problems:
        print("-", p)
    sys.exit(1)
print(f"PASS theme/button check: 1 theme, {len(button_ids)} buttons wired, phone viewport present")
