#!/usr/bin/env python3
import pathlib, re
APP = pathlib.Path(__file__).resolve().parents[1]
html = (APP / "webapp/index.html").read_text(encoding="utf-8")
assert "btn-open-guide" in html, "Persistent guide button must remain available"
assert not re.search(r"\bon[a-z]+\s*=", html, re.I), "Inline event attributes are forbidden"
print("PASS: workspace smoke invariants verified")
