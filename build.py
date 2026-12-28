import argparse
import csv
import hashlib
import json
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parent


def render_chart_data(rows):
    # Keep empty cells as null and prevent data from closing the script tag.
    data = [{key: value or None for key, value in row.items()} for row in rows]
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    payload = payload.replace("<", r"\u003c")
    return f"  var transferRows = {payload};\n"


def replace_generated(path, start, end, content):
    before, generated = path.read_text(encoding="utf-8").split(start + "\n")
    _, after = generated.split(end + "\n")
    return before + start + "\n" + content + end + "\n" + after


def render_png(rows, source):
    subprocess.run(
        ["node", "render-png.cjs"],
        cwd=ROOT,
        input=json.dumps(rows, ensure_ascii=False).encode("utf-8"),
        check=True,
    )
    # Let consumers reject mixed releases while the CDN is catching up.
    manifest = {
        "csv_sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
        "png_sha256": hashlib.sha256((ROOT / "wings-of-the-points.png").read_bytes()).hexdigest(),
    }
    (ROOT / "wings-of-the-points.json").write_text(json.dumps(manifest) + "\n", encoding="utf-8")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--png", action="store_true", help="also render the featured image and its checksums")
    args = parser.parse_args()
    csv_path = ROOT / "_data/transfers.csv"
    with csv_path.open(encoding="utf-8-sig", newline="") as source:
        rows = list(csv.DictReader(source))

    chart = ROOT / "index.html"
    chart_html = replace_generated(
        chart,
        "  /* BEGIN GENERATED CHART DATA */",
        "  /* END GENERATED CHART DATA */",
        render_chart_data(rows),
    )
    chart.write_bytes(chart_html.encode("utf-8"))
    if args.png:
        render_png(rows, csv_path)


if __name__ == "__main__":
    main()
