#!/usr/bin/env python3
"""Build the official house-plan-designer HTML, then append the Green Appliance Lab.

The upstream template file is never edited. The generated base HTML is kept in
build/base-designer.html so the extension can be diff-reviewed separately.
"""
import argparse
import json
import os
import subprocess
import sys
from pathlib import Path


HERE = Path(__file__).resolve().parent
PROJECT = HERE.parent


def default_house_skill():
    candidates = [
        os.environ.get("HOUSE_PLAN_DESIGNER_SKILL", ""),
        PROJECT.parent / "house-plan-designer",
        PROJECT.parent / "dsh-home" / "skills" / "house-plan-designer",
        Path.home() / ".claude" / "skills" / "house-plan-designer",
    ]
    for candidate in candidates:
        if candidate and (Path(candidate) / "scripts" / "build.py").exists():
            return Path(candidate)
    raise FileNotFoundError(
        "house-plan-designer skill not found; pass --house-skill or set HOUSE_PLAN_DESIGNER_SKILL"
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("spec", nargs="?", default=str(PROJECT / "spec.json"))
    parser.add_argument("-o", "--out", default=str(PROJECT / "baisha-jiaxu-green-designer.html"))
    parser.add_argument("--house-skill", help="path to the installed house-plan-designer skill")
    parser.add_argument("--base-out", default=str(PROJECT / "build" / "base-designer.html"))
    args = parser.parse_args()

    house = Path(args.house_skill).resolve() if args.house_skill else default_house_skill()
    spec = Path(args.spec).resolve()
    out = Path(args.out).resolve()
    base_out = Path(args.base_out).resolve()
    base_out.parent.mkdir(parents=True, exist_ok=True)
    out.parent.mkdir(parents=True, exist_ok=True)

    cmd = [
        sys.executable,
        str(house / "scripts" / "build.py"),
        str(spec),
        "-o",
        str(base_out),
        "--template",
        str(house / "assets" / "template.html"),
    ]
    subprocess.run(cmd, check=True)

    html = base_out.read_text(encoding="utf-8")
    hook = 'location.search.includes("debug")&&(window.__designer='
    if html.count(hook) != 1:
        raise RuntimeError(
            "official template debug-hook signature changed; re-check the post-build injection"
        )
    # Expose the same read-only app handle to the green extension in normal mode.
    # The upstream assets/template.html stays untouched.
    html = html.replace(hook, "(window.__designer=", 1)
    if 'id="green-lab-style"' in html or 'id="green-lab-script"' in html:
        raise RuntimeError("base HTML is already extended; rebuild from the official template")

    css = (HERE / "green_layer.css").read_text(encoding="utf-8")
    js = (HERE / "green_layer.js").read_text(encoding="utf-8")
    upstream_license = (house / "LICENSE").read_text(encoding="utf-8").strip()
    upstream_notice = (
        "\n<!--\n"
        "Upstream designer template: house-plan-designer\n"
        "Source: https://github.com/ZWD11/house-plan-designer\n"
        "The upstream template's MIT license follows and is included in this standalone file.\n\n"
        + upstream_license.replace("--", "- -")
        + "\n-->\n"
    )
    favicon = (
        '<link rel="icon" href="data:image/svg+xml,'
        "%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E"
        "%3Crect width='64' height='64' rx='14' fill='%23173e31'/%3E"
        "%3Cpath d='M16 37c0-14 11-21 32-20 0 23-10 32-25 32h-7V37Z' fill='%23d9ef7f'/%3E"
        "%3Cpath d='M18 49c8-13 17-20 28-24' fill='none' stroke='%23173e31' stroke-width='3' stroke-linecap='round'/%3E"
        '%3C/svg%3E">'
    )
    if "</head>" not in html or "</body>" not in html:
        raise RuntimeError("unexpected HTML skeleton from build.py")
    html = html.replace(
        "</head>", '<style id="green-lab-style">\n' + css + "\n</style>\n</head>", 1
    )
    html = html.replace("</head>", favicon + "\n</head>", 1)
    html = html.replace(
        "</body>", '<script id="green-lab-script">\n' + js + "\n</script>\n</body>", 1
    )
    html = html.replace("</body>", upstream_notice + "</body>", 1)

    out.write_text(html, encoding="utf-8", newline="\n")
    result = {
        "out": str(out),
        "sizeMiB": round(len(html.encode("utf-8")) / 1024 / 1024, 2),
        "houseSkill": str(house),
        "greenLayerBytes": len(js.encode("utf-8")) + len(css.encode("utf-8")),
        "debugHookAlwaysOn": True,
    }
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    main()
