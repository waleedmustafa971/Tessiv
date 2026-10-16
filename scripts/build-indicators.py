"""Builds Tessiv's indicator pack from pinned public sources. Run from the project root:

    py scripts/build-indicators.py <AssoEchap commit> <mvt-indicators commit> <AmnestyTech investigations commit>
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


# Advanced (mercenary) spyware indicators indexed by MVT. Only collections hosted in these repositories are used,
# because their licences allow redistribution with credit: MVT indicators (MIT) and Amnesty Tech investigations (CC BY 2.0).
MVT_REPOS = {
    ("mvt-project", "mvt-indicators"): {"license": "MIT", "licenseUrl": "https://github.com/mvt-project/mvt-indicators/blob/main/LICENSE"},
    ("AmnestyTech", "investigations"): {"license": "CC BY 2.0", "licenseUrl": "https://creativecommons.org/licenses/by/2.0/"},
}
# Widely used services that must never be refused, whatever a feed lists (shared hosting appears in some reports).
NEVER_BLOCK = {
    "google.com", "googleapis.com", "gstatic.com", "googleusercontent.com", "appspot.com", "firebaseio.com", "youtube.com",
    "apple.com", "icloud.com", "mzstatic.com", "microsoft.com", "live.com", "windows.net", "azurewebsites.net", "amazonaws.com",
    "cloudfront.net", "akamaihd.net", "cloudflare.com", "facebook.com", "fbcdn.net", "whatsapp.net", "whatsapp.com",
    "instagram.com", "telegram.org", "github.com", "githubusercontent.com", "wikipedia.org", "twitter.com", "x.com",
}
STIX = re.compile(r"\[\s*([a-z0-9:._'-]+)\s*=\s*'([^']+)'\s*\]", re.I)


def never_block(domain):
    return any(domain == d or domain.endswith("." + d) for d in NEVER_BLOCK)


def advanced_families(mvt_commit, amnesty_commit):
    pins = {("mvt-project", "mvt-indicators"): mvt_commit, ("AmnestyTech", "investigations"): amnesty_commit}
    index = yaml.safe_load(fetch_url(f"https://raw.githubusercontent.com/mvt-project/mvt-indicators/{mvt_commit}/indicators.yaml"))
    families, sources, dropped = [], {}, 0
    for entry in index["indicators"]:
        github = entry.get("github") or {}
        key = (github.get("owner"), github.get("repo"))
        if entry.get("type") != "github" or key not in MVT_REPOS:
            continue
        stix = json.loads(fetch_url(f"https://raw.githubusercontent.com/{key[0]}/{key[1]}/{pins[key]}/{github['path']}"))
        packages, domains, samples = set(), set(), set()
        for obj in stix.get("objects", []):
            if obj.get("type") != "indicator":
                continue
            for field, value in STIX.findall(obj.get("pattern", "")):
                field, value = field.lower(), value.strip().lower()
                if field == "domain-name:value" and DOMAIN.match(value):
                    if never_block(value):
                        dropped += 1
                    else:
                        domains.add(value)
                elif field == "app:id" and PACKAGE.match(value):
                    packages.add(value)
                elif field.startswith("file:hashes") and "256" in field and SHA256.match(value):
                    samples.add(value)
        name = re.sub(r"\s*Indicators of Compromise\s*$", "", str(entry["name"])).strip()[:80]
        families.append({"name": name, "type": "mercenary", "source": "mvt" if key[0] == "mvt-project" else "amnesty",
                         "packages": sorted(packages), "certificatesSha1": [], "domains": sorted(domains), "samples": sorted(samples)})
        sources[key] = True
    return families, dropped


def fetch_url(url):
    with urllib.request.urlopen(url, timeout=60) as response:
        return response.read().decode("utf-8")


def main():
    if len(sys.argv) != 4 or not all(re.fullmatch(r"[0-9a-f]{40}", a) for a in sys.argv[1:]):
        sys.exit("usage: build-indicators.py <AssoEchap commit> <mvt-indicators commit> <AmnestyTech investigations commit>")
    commit, mvt_commit, amnesty_commit = sys.argv[1:]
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
    # Advanced spyware collections: their sample hashes are recorded like Echap's.
    advanced, dropped = advanced_families(mvt_commit, amnesty_commit)
    for family in advanced:
        families.append(family)
        samples.extend([sha, len(families) - 1] for sha in family.pop("samples"))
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
            "id": "mvt",
            "name": "MVT indicators (advanced spyware)",
            "url": "https://github.com/mvt-project/mvt-indicators",
            "commit": mvt_commit,
            **MVT_REPOS[("mvt-project", "mvt-indicators")],
            "changes": "Domains, Android app ids and SHA-256 file hashes taken from STIX2 files; entries under widely used services dropped.",
        }, {
            "id": "amnesty",
            "name": "Amnesty International Security Lab investigations",
            "url": "https://github.com/AmnestyTech/investigations",
            "commit": amnesty_commit,
            **MVT_REPOS[("AmnestyTech", "investigations")],
            "changes": "Domains, Android app ids and SHA-256 file hashes taken from STIX2 files; entries under widely used services dropped.",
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
    print(f"{len(pack['families'])} families ({len(advanced)} advanced spyware), {counts}, {len(pack['samples'])} sample hashes, {len(official)} official apps, {dropped} never-block domains dropped -> {OUT}")


if __name__ == "__main__":
    main()
