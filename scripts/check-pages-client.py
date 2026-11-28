#!/usr/bin/env python3
"""Check the GitHub Pages cache-bust for the static client.

--source
    index.html still asks Jekyll to stamp style.css and game.js, and the
    hand-edited ?v=N query is gone.

--site DIR
    The Pages build wrote EXPECT_SHA into those URLs and left the game page
    unwrapped. game.js and style.css match the source bytes.
"""

import argparse
import hashlib
import os
import pathlib
import re
import sys


ROOT = pathlib.Path(__file__).resolve().parents[1]
SHA_RE = re.compile(r"^[0-9a-f]{40}$")
# A hand-edited counter such as ?v=29. A commit SHA is hex, so digits may
# continue into a-f and must not count as the old manual query.
MANUAL_V = re.compile(r"\?v=\d+(?![\da-fA-F])")


def fail(msg):
    print("cache-bust check failed: " + msg, file=sys.stderr)
    return 1


def read(path):
    return path.read_text(encoding="utf-8")


def check_source():
    index = read(ROOT / "index.html")
    if not index.startswith("---\nlayout: none\n---\n"):
        return fail("index.html must start with layout: none so Pages does not wrap the game")
    required = [
        "{% assign asset_v = site.github.build_revision | append: '' %}",
        'href="style.css?v={{ asset_v }}"',
        'src="game.js?v={{ asset_v }}"',
        '<meta name="bc-build" content="{{ asset_v }}">',
        'id="buildId"',
        'id="c"',
    ]
    for snippet in required:
        if snippet not in index:
            return fail("index.html is missing " + snippet)
    if MANUAL_V.search(index):
        return fail("index.html still has a hand-edited ?v=N asset URL")
    if MANUAL_V.search(read(ROOT / "preview" / "upgrades.html")):
        return fail("preview/upgrades.html still pins a hand-edited ?v=N URL")
    for name in ("game.js", "style.css"):
        text = read(ROOT / name)
        if "{{" in text or "{%" in text:
            return fail(name + " must stay a static file (no Liquid tags)")
    print("source cache-bust template ok")
    return 0


def sha256(path):
    h = hashlib.sha256()
    h.update(path.read_bytes())
    return h.hexdigest()


def check_site(site_dir):
    expect = os.environ.get("EXPECT_SHA", "")
    if not SHA_RE.match(expect):
        return fail("EXPECT_SHA must be the 40-character commit SHA")
    site = pathlib.Path(site_dir)
    index_path = site / "index.html"
    if not index_path.is_file():
        return fail("missing " + str(index_path))
    index = read(index_path)
    if "{{" in index or "{%" in index:
        return fail("published index.html still contains Liquid")
    if index.lower().count("<html") != 1:
        return fail("published index.html should be the game page, not a theme wrapper")
    if "markdown-body" in index:
        return fail("published index.html picked up the Primer layout")
    for snippet in (
        'href="style.css?v=%s"' % expect,
        'src="game.js?v=%s"' % expect,
        'content="%s"' % expect,
        'id="c"',
        "Boundless Crown",
        'id="buildId"',
    ):
        if snippet not in index:
            return fail("published index.html is missing " + snippet)
    if MANUAL_V.search(index):
        return fail("published index.html still has a hand-edited ?v=N asset URL")
    for name in ("game.js", "style.css"):
        built = site / name
        source = ROOT / name
        if not built.is_file():
            return fail("published site is missing " + name)
        if sha256(built) != sha256(source):
            return fail("published " + name + " does not match the source file")
    print("published cache-bust ok: ?v=" + expect)
    return 0


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--source", action="store_true")
    mode.add_argument("--site", metavar="DIR")
    args = parser.parse_args()
    if args.source:
        return check_source()
    return check_site(args.site)


if __name__ == "__main__":
    sys.exit(main())
