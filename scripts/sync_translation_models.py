"""Stage released Firefox translation models for BookReader's Internet Archive item."""

import argparse
import gzip
import hashlib
import json
import re
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

MOZILLA = "https://storage.googleapis.com/moz-fx-translations-data--303e-prod-translations-data"
ITEM = "mozilla-translate-models"
REGISTRY = f"https://archive.org/download/{ITEM}/firefox_models/registry.json"
MAX_FILE_SIZE = 96 * 1024 * 1024

# Firefox language tags differ from the training identifiers in models.json.
LANGUAGES = {"zh": "zh-Hans", "zh_hant": "zh-Hant", "hbs": "bs"}
PARTS = {"lexicalShortlist": "lex", "srcVocab": "srcvocab", "trgVocab": "trgvocab"}


def fetch_json(url):
    with urlopen(url, timeout=60) as response:
        return json.load(response)


def releases(index):
    """Prefer desktop releases, then full-sized models over tiny alternatives."""
    for pair, variants in index["models"].items():
        candidates = [
            v for v in variants if v["releaseStatus"] in ("Release", "Release Desktop")
        ]
        if not candidates:
            continue
        selected = max(
            candidates,
            key=lambda v: (
                v["releaseStatus"] == "Release Desktop",
                v["architecture"] != "tiny",
            ),
        )
        src, dst = selected["sourceLanguage"], selected["targetLanguage"]
        key = LANGUAGES.get(src, src) + LANGUAGES.get(dst, dst)
        files = {PARTS.get(k, k): f for k, f in selected["files"].items()}
        if set(files) not in (
            {"model", "lex", "vocab"},
            {"model", "lex", "srcvocab", "trgvocab"},
        ):
            raise ValueError(f"Unexpected files for {pair}")
        if not {"uncompressedSize", "uncompressedHash"} <= files["model"].keys():
            raise ValueError(f"Missing integrity metadata for {pair}")
        yield pair, key, files


def matches(entry, files):
    # Mozilla publishes the uncompressed SHA-256 of the model for each bundle.
    model = files["model"]
    return (
        entry.keys() == files.keys()
        and entry["model"]["expectedSha256Hash"] == model["uncompressedHash"]
        and entry["model"]["size"] == model["uncompressedSize"]
    )


def write_atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = NamedTemporaryFile(dir=path.parent, delete=False)
    try:
        with tmp:
            tmp.write(data)
        Path(tmp.name).replace(path)
    finally:
        Path(tmp.name).unlink(missing_ok=True)


def download(source, folder):
    path = source["path"]
    if not re.fullmatch(r"models/[\w./-]+\.gz", path) or ".." in path.split("/"):
        raise ValueError(f"Invalid model path: {path}")
    with urlopen(f"{MOZILLA}/{path}", timeout=120) as response:
        with gzip.GzipFile(fileobj=response) as stream:
            data = stream.read(MAX_FILE_SIZE + 1)
    if not data or len(data) > MAX_FILE_SIZE:
        raise ValueError(f"Invalid file size: {path}")
    digest = hashlib.sha256(data).hexdigest()
    if "uncompressedSize" in source and len(data) != source["uncompressedSize"]:
        raise ValueError(f"Size mismatch: {path}")
    if "uncompressedHash" in source and digest != source["uncompressedHash"]:
        raise ValueError(f"Integrity check failed: {path}")
    name = f"files/{digest}{Path(path).with_suffix('').suffix}"
    write_atomic(folder / name, data)
    return {"name": name, "size": len(data), "expectedSha256Hash": digest}


def cached(file, folder):
    name = file["name"]
    if not re.fullmatch(r"files/[a-f0-9]{64}\.(bin|spm)", name):
        return False
    path = folder / name
    return (
        path.stem == file["expectedSha256Hash"]
        and path.is_file()
        and path.stat().st_size == file["size"]
        and hashlib.sha256(path.read_bytes()).hexdigest() == file["expectedSha256Hash"]
    )


def publish(folder, names, previous):
    from internetarchive import get_item

    item = get_item(ITEM)
    for name in sorted(names):
        item.upload_file(str(folder / name), key=f"firefox_models/{name}", verify=True)
    # Abort if another update was published while we were uploading the files.
    if fetch_json(REGISTRY) != previous:
        raise RuntimeError("The IA registry changed during the sync. Run again.")
    item.upload_file(
        str(folder / "registry.json"), key="firefox_models/registry.json", verify=True
    )


def sync(output, pairs, dry_run=False, upload=False):
    available = {
        pair: (key, files)
        for pair, key, files in releases(fetch_json(f"{MOZILLA}/db/models.json"))
    }
    unknown = set(pairs) - available.keys()
    if unknown:
        raise ValueError(f"No desktop release for: {', '.join(sorted(unknown))}")

    previous = fetch_json(REGISTRY)
    registry = previous.copy()
    folder = output / "firefox_models"
    manifest = folder / "registry.json"
    local = {}
    if not dry_run and manifest.exists():
        local = json.loads(manifest.read_text(encoding="utf-8"))
    pending = set()
    changes = 0
    for pair in sorted(set(pairs) or available.keys()):
        key, files = available[pair]
        if matches(previous.get(key, {}), files):
            continue
        changes += 1
        print("Update" if key in previous else "Add", pair, flush=True)
        if dry_run:
            continue

        old = local.get(key, {})
        same_release = matches(old, files)
        entry = {}
        for part, source in files.items():
            if same_release and cached(old[part], folder):
                entry[part] = old[part]
            else:
                entry[part] = download(source, folder)
        registry[key] = entry
        pending.update(file["name"] for file in entry.values())

    print(f"Language pairs to sync: {changes}")
    if not dry_run and changes:
        write_atomic(manifest, (json.dumps(registry, indent=2) + "\n").encode())
        if upload:
            publish(folder, pending, previous)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--pair",
        action="append",
        default=[],
        help="e.g. es-en (repeatable, default: all)",
    )
    parser.add_argument(
        "--output", type=Path, help="parent directory for firefox_models/"
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="compare registries only")
    mode.add_argument(
        "--upload",
        action="store_true",
        help=f"publish changes to {ITEM} on archive.org",
    )
    args = parser.parse_args()
    if not args.output and not args.dry_run:
        parser.error("specify --dry-run or --output DIRECTORY")
    try:
        sync(args.output or Path.cwd(), args.pair, args.dry_run, args.upload)
    except (OSError, ValueError, EOFError, RuntimeError, ImportError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
