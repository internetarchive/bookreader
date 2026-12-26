import gzip
import hashlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from scripts import sync_translation_models as sync


def variant(status="Release", architecture="base-memory", split=False):
    parts = ["model", "lexicalShortlist"]
    parts += ["srcVocab", "trgVocab"] if split else ["vocab"]
    files = {}
    for part in parts:
        ext = "spm" if "vocab" in part.lower() else "bin"
        files[part] = {"path": f"models/en-ja/{part}.{ext}.gz"}
    files["model"].update(
        uncompressedSize=5, uncompressedHash=hashlib.sha256(b"model").hexdigest()
    )
    return {
        "sourceLanguage": "en",
        "targetLanguage": "ja",
        "releaseStatus": status,
        "architecture": architecture,
        "files": files,
    }


class SyncTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.output = Path(tmp.name) / "stage"
        self.folder = self.output / "firefox_models"
        self.manifest = self.folder / "registry.json"
        self.models = {"en-ja": [variant()]}
        self.remote = {"esen": {"model": {"name": "files/existing.bin"}}}
        self.downloads = []

        def respond(url, timeout):
            if url == sync.REGISTRY:
                return io.BytesIO(json.dumps(self.remote).encode())
            if url == f"{sync.MOZILLA}/db/models.json":
                return io.BytesIO(json.dumps({"models": self.models}).encode())
            part = url.split("/")[-1].split(".")[0]
            self.downloads.append(part)
            return io.BytesIO(gzip.compress(part.encode()))

        requests = patch.object(sync, "urlopen", side_effect=respond)
        requests.start()
        self.addCleanup(requests.stop)

    def test_dry_run_and_unreleased_pair_do_not_download(self):
        self.models["ja-en"] = [
            variant("Nightly"),
            variant(None),
            variant("Release Android"),
        ]
        sync.sync(self.output, [], dry_run=True)
        with self.assertRaisesRegex(ValueError, "No desktop release"):
            sync.sync(self.output, ["ja-en"])
        self.assertFalse(self.output.exists())
        self.assertEqual(self.downloads, [])

    def test_prefers_desktop_release_and_maps_split_vocabulary(self):
        self.models["en-ja"] = [
            variant("Release Android"),
            variant("Release Desktop", "base", split=True),
        ]
        sync.sync(self.output, ["en-ja"])
        registry = json.loads(self.manifest.read_text())
        self.assertEqual(registry["esen"], self.remote["esen"])
        self.assertEqual(
            set(registry["enja"]), {"model", "lex", "srcvocab", "trgvocab"}
        )
        lex = registry["enja"]["lex"]
        self.assertEqual((self.folder / lex["name"]).read_bytes(), b"lexicalShortlist")
        self.assertEqual(lex["size"], len(b"lexicalShortlist"))
        self.assertEqual(
            lex["expectedSha256Hash"], hashlib.sha256(b"lexicalShortlist").hexdigest()
        )

    def test_prefers_full_size_release_and_keeps_chinese_variants_distinct(self):
        tiny = variant(architecture="tiny")
        full = variant(split=True)
        for model in (tiny, full):
            model["targetLanguage"] = "zh_hant"
        simplified = variant()
        simplified["targetLanguage"] = "zh"
        self.models = {"en-zh_hant": [tiny, full], "en-zh": [simplified]}
        sync.sync(self.output, [])
        registry = json.loads(self.manifest.read_text())
        self.assertIn("srcvocab", registry["enzh-Hant"])
        self.assertIn("vocab", registry["enzh-Hans"])

    def test_unchanged_remote_model_is_skipped(self):
        sync.sync(self.output, [])
        self.remote = json.loads(self.manifest.read_text())
        self.downloads.clear()
        with patch.object(sync, "publish") as publish:
            sync.sync(self.output, [], upload=True)
            publish.assert_not_called()
        self.assertEqual(self.downloads, [])

    def test_reuses_verified_files_and_repairs_corruption(self):
        sync.sync(self.output, [])
        entry = json.loads(self.manifest.read_text())["enja"]
        self.assertEqual(set(entry), {"model", "lex", "vocab"})
        path = self.folder / entry["model"]["name"]
        path.write_bytes(b"wrong")
        self.downloads.clear()
        sync.sync(self.output, [])
        self.assertEqual(self.downloads, ["model"])
        self.assertEqual(path.read_bytes(), b"model")

    def test_bad_hash_leaves_existing_registry_intact(self):
        sync.sync(self.output, [])
        before = self.manifest.read_bytes()
        self.models["en-ja"][0]["files"]["model"]["uncompressedHash"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "Integrity check failed"):
            sync.sync(self.output, [])
        self.assertEqual(self.manifest.read_bytes(), before)

    def test_refuses_to_publish_over_a_newer_registry(self):
        ia = Mock()
        with patch.dict(sys.modules, internetarchive=ia):
            with self.assertRaisesRegex(RuntimeError, "registry changed"):
                sync.publish(self.folder, [], {})
        ia.get_item.return_value.upload_file.assert_not_called()

    def test_rejects_malformed_releases(self):
        del self.models["en-ja"][0]["files"]["model"]["uncompressedHash"]
        with self.assertRaisesRegex(ValueError, "Missing integrity"):
            sync.sync(self.output, [])
        self.assertEqual(self.downloads, [])

    def test_upload_publishes_registry_last_and_stops_on_failure(self):
        ia = Mock()
        upload = ia.get_item.return_value.upload_file
        with patch.dict(sys.modules, internetarchive=ia):
            sync.sync(self.output, [], upload=True)
            self.assertEqual(upload.call_count, 4)
            self.assertEqual(
                upload.call_args.kwargs["key"], "firefox_models/registry.json"
            )
            upload.reset_mock()
            upload.side_effect = OSError("upload failed")
            with self.assertRaises(OSError):
                sync.sync(self.output, [], upload=True)
            self.assertEqual(upload.call_count, 1)
            self.assertTrue(
                upload.call_args.kwargs["key"].startswith("firefox_models/files/")
            )
