#!/usr/bin/env python3
"""Fail if the one-theme rule or button wiring breaks."""
import pathlib
import re
import sys

root = pathlib.Path(__file__).resolve().parents[1]
html = (root / "public/index.html").read_text()
app = (root / "public/app.js").read_text()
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

button_ids = re.findall(r'<button[^>]+id="([^"]+)"', html)
for bid in button_ids:
    if f'$("{bid}")' not in app and f"getElementById(\"{bid}\")" not in app:
        problems.append(f"button #{bid} has no handler in app.js")

if problems:
    print("FAIL theme/button check:")
    for p in problems:
        print("-", p)
    sys.exit(1)
print(f"PASS theme/button check: 1 theme, {len(button_ids)} buttons wired, phone viewport present")
