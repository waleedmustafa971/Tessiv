"""Builds Tessiv's indicator pack from pinned public sources. Run from the project root:

    py scripts/build-indicators.py <AssoEchap commit>
    node scripts/sign-indicators.mjs

Output: android/app/src/main/assets/indicators/pack.json (then pack.sig from the signing step).
Only data is copied; nothing from the sources is executed.
"""
import csv
import io
import json
import re
import sys
import urllib.request
from datetime import date, timezone, datetime

import yaml

REPO = "AssoEchap/stalkerware-indicators"
OUT = "android/app/src/main/assets/indicators/pack.json"
PACKAGE = re.compile(r"^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$")
SHA1 = re.compile(r"^[0-9a-f]{40}$")
SHA256 = re.compile(r"^[0-9a-f]{64}$")
# Android's public AOSP signing keys (build/target/product/security, main, fetched 2026-10-16). Anyone can sign with
# them, and they also sign built-in components on many phones, so a match proves nothing and they are never indicators.
PUBLIC_AOSP_KEYS = {
    "61ed377e85d386a8dfee6b864bd85b0bfaa5af81",  # testkey
    "27196e386b875e76adf700e7ea84e4c6eee33dfa",  # platform
    "5b368cff2da2686996bc95eac190eaa4f5630fe5",  # shared
    "b79df4a82e90b57ea76525ab7037ab238a42f5d3",  # media
    "7c8bdabd21f953a1b18ccbe7b91393d9fdf94830",  # networkstack
    "dc0605cdd6552d84481d8fcce4a8d28e294e570b",  # bluetooth
    "2cdc0be9a0b9ec3d4a0d3a958023a770ba5a0a6d",  # nfc
    "74847689bd67577964ae628af2301acf8910b499",  # sdk_sandbox
    "0697713921e865d01c45c4a88d457a9d96f43927",  # cts_uicc_2021
}
DOMAIN = re.compile(r"^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$")


def fetch(commit, path):
    url = f"https://raw.githubusercontent.com/{REPO}/{commit}/{path}"
    with urllib.request.urlopen(url, timeout=60) as response:
        return response.read().decode("utf-8")


def clean(values, pattern, transform=str.lower):
    out = set()
    for value in values or []:
        value = transform(str(value).strip())
        if pattern.match(value):
            out.add(value)
    return sorted(out)


def main():
    if len(sys.argv) != 2 or not re.fullmatch(r"[0-9a-f]{40}", sys.argv[1]):
        sys.exit("usage: build-indicators.py <40-hex AssoEchap commit>")
    commit = sys.argv[1]
    families = []
    for path, kind in (("ioc.yaml", "stalkerware"), ("watchware.yaml", "watchware")):
        for entry in yaml.safe_load(fetch(commit, path)):
            c2 = entry.get("c2") or {}
            families.append({
                "name": str(entry["name"])[:80],
                "type": "watchware" if entry.get("type") == "watchware" or kind == "watchware" else "stalkerware",
                "packages": clean(entry.get("packages"), PACKAGE, str),
                "certificatesSha1": [c for c in clean(entry.get("certificates"), SHA1) if c not in PUBLIC_AOSP_KEYS],
                "domains": clean(list(entry.get("websites") or []) + list(c2.get("domains") or []), DOMAIN),
            })
    by_name = {f["name"]: f for f in families}
    samples = []
    for row in csv.DictReader(io.StringIO(fetch(commit, "samples.csv"))):
        sha = row["SHA256"].strip().lower()
        family = by_name.get(row["App"].strip())
        if SHA256.match(sha) and family is not None:
            samples.append([sha, families.index(family)])
            cert = row["Certificate"].strip().lower()
            if SHA1.match(cert) and cert not in family["certificatesSha1"] and cert not in PUBLIC_AOSP_KEYS:
                family["certificatesSha1"] = sorted(family["certificatesSha1"] + [cert])
    with open("scripts/indicators/official-apps.json", encoding="utf-8") as handle:
        official = json.load(handle)["apps"]
    for app in official:
        assert all(PACKAGE.match(p) for p in app["packages"]) and all(SHA256.match(c) for c in app["certificatesSha256"])
    today = datetime.now(timezone.utc).date()
    pack = {
        "schemaVersion": 1,
        "packVersion": int(today.strftime("%Y%m%d")),
        "created": today.isoformat(),
        "sources": [{
            "id": "assoechap",
            "name": "Echap stalkerware indicators",
            "url": f"https://github.com/{REPO}",
            "commit": commit,
            "license": "CC BY 4.0",
            "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
            "changes": "Converted to Tessiv's JSON format; malformed entries and Android's public AOSP signing keys dropped; certificates from samples.csv merged into their families.",
        }, {
            "id": "tessiv-official-apps",
            "name": "Tessiv verified official app signatures",
            "url": "https://github.com/waleedmustafa971/Tessiv",
            "license": "Facts recorded by Tessiv",
        }],
        "families": [f for f in families if f["packages"] or f["certificatesSha1"] or f["domains"]],
        "samples": [],
        "officialApps": official,
    }
    index = {id(f): i for i, f in enumerate(pack["families"])}
    pack["samples"] = sorted({sha: index[id(families[fam])] for sha, fam in samples if id(families[fam]) in index}.items())
    with open(OUT, "w", encoding="utf-8", newline="\n") as handle:
        json.dump(pack, handle, ensure_ascii=False, separators=(",", ":"), sort_keys=False)
    counts = {k: sum(len(f[k]) for f in pack["families"]) for k in ("packages", "certificatesSha1", "domains")}
    print(f"{len(pack['families'])} families, {counts}, {len(pack['samples'])} sample hashes, {len(official)} official apps -> {OUT}")


if __name__ == "__main__":
    main()
