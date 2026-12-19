"""
Synthetic, isolated unit & integration tests for UrbanResolve AI dataset tools.

Creates only temporary synthetic images inside `tempfile.TemporaryDirectory()`
and never touches `ai-service/datasets/civic_issues/` images or `server/uploads/`.
"""

from __future__ import annotations

import csv
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import cv2
import numpy as np
from PIL import Image

SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import dataset_split
from dataset_audit import AuditThresholds, run_dataset_audit
from dataset_deduplicate import run_duplicate_detection
from dataset_split import SplitGuardError, SplitTransactionError, run_dataset_split
from dataset_utils import CLASSES, UnsafeSymlinkError, compute_sha256, iter_raw_files


def _make_textured_array(seed: int, width: int = 320, height: int = 240) -> np.ndarray:
    """Create a deterministic high-frequency checkerboard/gradient image with sharp edges."""
    rng = np.random.default_rng(seed)
    img = np.zeros((height, width, 3), dtype=np.uint8)
    block = 16
    for y in range(0, height, block):
        for x in range(0, width, block):
            if ((x // block) + (y // block) + seed) % 2 == 0:
                img[y : y + block, x : x + block] = (
                    int(rng.integers(140, 255)),
                    int(rng.integers(140, 255)),
                    int(rng.integers(140, 255)),
                )
            else:
                img[y : y + block, x : x + block] = (
                    int(rng.integers(0, 80)),
                    int(rng.integers(0, 80)),
                    int(rng.integers(0, 80)),
                )
    cv2.rectangle(img, (20, 20), (width - 20, height - 20), (255, 255, 0), 3)
    cv2.line(img, (10, height // 2), (width - 10, height // 2), (0, 255, 255), 2)
    return img


def _save_bgr(path: Path, bgr: np.ndarray, pil_format: str = "JPEG") -> None:
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
    Image.fromarray(rgb).save(path, format=pil_format, quality=92)


def _create_empty_dataset_tree(root: Path) -> None:
    for split in ("raw", "train", "val", "test"):
        for cls in CLASSES:
            (root / split / cls).mkdir(parents=True, exist_ok=True)


def _populate_clean_raw(root: Path, per_class_counts: dict[str, int]) -> dict[Path, str]:
    """Create distinct sharp JPEG images and return `{path: sha256}` map."""
    hashes: dict[Path, str] = {}
    seed_counter = 1000
    for cls, count in per_class_counts.items():
        for idx in range(count):
            seed_counter += 13
            p = root / "raw" / cls / f"{cls}_{idx:02d}.jpg"
            _save_bgr(p, _make_textured_array(seed_counter, 320, 240))
            hashes[p] = compute_sha256(p)
    return hashes


class DatasetToolsTests(unittest.TestCase):
    def test_audit_recognizes_valid_corrupt_small_unusual_and_blurry_images(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "civic_issues"
            _create_empty_dataset_tree(root)

            _save_bgr(root / "raw" / "pothole" / "sharp_1.jpg", _make_textured_array(1, 320, 240))
            _save_bgr(root / "raw" / "pothole" / "sharp_2.png", _make_textured_array(2, 400, 300), "PNG")

            blurry = cv2.GaussianBlur(_make_textured_array(3, 320, 240), (31, 31), 10.0)
            _save_bgr(root / "raw" / "garbage" / "blurry.jpg", blurry)

            _save_bgr(root / "raw" / "drainage" / "tiny.png", _make_textured_array(4, 64, 48), "PNG")
            _save_bgr(root / "raw" / "streetlight" / "weird.bmp", _make_textured_array(5, 256, 256), "BMP")
            (root / "raw" / "water_leak" / "corrupt.jpg").write_bytes(b"\xff\xd8\xff\xe0CORRUPT_PAYLOAD")
            (root / "raw" / "non_civic" / "notes.txt").write_text("not an image", encoding="utf-8")

            summary = run_dataset_audit(
                dataset_root=root,
                thresholds=AuditThresholds(min_width=128, min_height=128, blur_threshold=100.0),
            )

            self.assertEqual(summary["total_files"], 7)
            self.assertEqual(summary["total_readable"], 5)
            self.assertEqual(summary["class_summaries"]["pothole"]["readable_images"], 2)
            self.assertEqual(summary["class_summaries"]["pothole"]["min_dimensions"], (320, 240))
            self.assertEqual(summary["class_summaries"]["pothole"]["max_dimensions"], (400, 300))
            self.assertEqual(summary["class_summaries"]["garbage"]["blurry_images"], 1)
            self.assertEqual(summary["class_summaries"]["drainage"]["small_images"], 1)
            self.assertEqual(summary["class_summaries"]["streetlight"]["unusual_format_images"], 1)
            self.assertEqual(summary["class_summaries"]["water_leak"]["corrupted_images"], 1)
            self.assertEqual(summary["class_summaries"]["non_civic"]["unsupported_files"], 1)

            self.assertTrue((root / "raw" / "water_leak" / "corrupt.jpg").exists())
            self.assertTrue((root / "raw" / "garbage" / "blurry.jpg").exists())
            self.assertTrue((root / "raw" / "non_civic" / "notes.txt").exists())

            with Path(summary["report_csv"]).open(encoding="utf-8") as handle:
                rows = list(csv.DictReader(handle))
            self.assertEqual(len(rows), 7)

    def test_duplicate_detection_exact_near_and_unique_non_destructive(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "civic_issues"
            _create_empty_dataset_tree(root)

            base = _make_textured_array(10, 360, 280)
            p_orig = root / "raw" / "pothole" / "orig.jpg"
            p_exact = root / "raw" / "pothole" / "orig_copy.jpg"
            p_near = root / "raw" / "pothole" / "orig_resized.jpg"
            p_distinct = root / "raw" / "pothole" / "distinct.jpg"

            _save_bgr(p_orig, base)
            p_exact.write_bytes(p_orig.read_bytes())
            _save_bgr(p_near, cv2.resize(base, (300, 233), interpolation=cv2.INTER_AREA))
            _save_bgr(p_distinct, _make_textured_array(99, 360, 280))

            summary = run_duplicate_detection(dataset_root=root, threshold=5)

            self.assertEqual(summary["total_images_hashed"], 4)
            self.assertEqual(summary["duplicate_group_count"], 1)
            self.assertEqual(summary["duplicate_image_count"], 3)
            self.assertFalse(summary["reviewed"])

            group_paths = {m["relative_path"] for m in summary["groups"][0]["members"]}
            self.assertEqual(
                group_paths,
                {
                    "raw/pothole/orig.jpg",
                    "raw/pothole/orig_copy.jpg",
                    "raw/pothole/orig_resized.jpg",
                },
            )
            self.assertTrue(p_exact.exists() and p_near.exists())

    def test_cross_class_duplicates_and_small_classes_1_to_5(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "civic_issues"
            _create_empty_dataset_tree(root)

            # Small classes with 1, 2, 3, 4, 5 images + cross-class duplicate across pothole & garbage
            _populate_clean_raw(
                root,
                {
                    "pothole": 1,
                    "garbage": 2,
                    "water_leak": 3,
                    "drainage": 4,
                    "streetlight": 5,
                    "tree_hazard": 1,
                },
            )
            shared = _make_textured_array(777, 320, 240)
            cross_a = root / "raw" / "tree_hazard" / "shared_scene.jpg"
            cross_b = root / "raw" / "non_civic" / "shared_scene_copy.jpg"
            _save_bgr(cross_a, shared)
            _save_bgr(cross_b, cv2.resize(shared, (280, 210)))

            dedup = run_duplicate_detection(dataset_root=root, threshold=5, scope="all-classes")
            self.assertEqual(dedup["duplicate_group_count"], 1)
            self.assertTrue(dedup["groups"][0]["cross_class"])

            # Verify determinism and execution with confirmation
            dry = run_dataset_split(
                dataset_root=root, seed=42, confirm_duplicates_reviewed=True, dry_run=True
            )
            actual = run_dataset_split(
                dataset_root=root, seed=42, confirm_duplicates_reviewed=True
            )
            self.assertEqual(dry["class_summary"], actual["class_summary"])

            # Small-class rounding checks (for independent classes without cross-class adjustments):
            # pothole (1) -> 1/0/0, garbage (2) -> 2/0/0, water_leak (3) -> 2/1/0,
            # drainage (4) -> 3/1/0, streetlight (5) -> 3/1/1
            self.assertEqual(actual["class_summary"]["pothole"], {"raw": 1, "train": 1, "val": 0, "test": 0, "total_split": 1})
            self.assertEqual(actual["class_summary"]["garbage"], {"raw": 2, "train": 2, "val": 0, "test": 0, "total_split": 2})
            self.assertEqual(actual["class_summary"]["water_leak"], {"raw": 3, "train": 2, "val": 1, "test": 0, "total_split": 3})
            self.assertEqual(actual["class_summary"]["drainage"], {"raw": 4, "train": 3, "val": 1, "test": 0, "total_split": 4})
            self.assertEqual(actual["class_summary"]["streetlight"], {"raw": 5, "train": 3, "val": 1, "test": 1, "total_split": 5})

            # Cross-class duplicate pair (tree_hazard/shared_scene.jpg & non_civic/shared_scene_copy.jpg)
            # must be placed inside the EXACT SAME split folder!
            splits_found = []
            for split_name in ("train", "val", "test"):
                if (root / split_name / "tree_hazard" / "shared_scene.jpg").is_file():
                    splits_found.append(split_name)
                if (root / split_name / "non_civic" / "shared_scene_copy.jpg").is_file():
                    splits_found.append(split_name)
            self.assertEqual(len(splits_found), 2)
            self.assertEqual(splits_found[0], splits_found[1])

    def test_strict_manifest_validation_cannot_be_bypassed(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "civic_issues"
            _create_empty_dataset_tree(root)
            base = _make_textured_array(30, 320, 240)
            p1 = root / "raw" / "pothole" / "a.jpg"
            p2 = root / "raw" / "pothole" / "b.jpg"
            _save_bgr(p1, base)
            p2.write_bytes(p1.read_bytes())

            dedup = run_duplicate_detection(dataset_root=root, threshold=5)
            manifest_file = Path(dedup["manifest_json"])
            valid_payload = json.loads(manifest_file.read_text(encoding="utf-8"))

            # 1. Malformed JSON
            manifest_file.write_text("{not valid json", encoding="utf-8")
            with self.assertRaises(SplitGuardError):
                run_dataset_split(dataset_root=root, confirm_duplicates_reviewed=True)

            # 2. "reviewed": "false" string must be rejected even with --confirm-duplicates-reviewed
            bad_reviewed = dict(valid_payload, reviewed="false")
            manifest_file.write_text(json.dumps(bad_reviewed), encoding="utf-8")
            with self.assertRaises(SplitGuardError):
                run_dataset_split(dataset_root=root, confirm_duplicates_reviewed=True)

            # 3. duplicate_group_count mismatch vs groups length (and boolean count)
            bad_count = dict(valid_payload, duplicate_group_count=0)
            manifest_file.write_text(json.dumps(bad_count), encoding="utf-8")
            with self.assertRaises(SplitGuardError):
                run_dataset_split(dataset_root=root, confirm_duplicates_reviewed=True)

            bool_count = dict(valid_payload, duplicate_group_count=True)
            manifest_file.write_text(json.dumps(bool_count), encoding="utf-8")
            with self.assertRaises(SplitGuardError):
                run_dataset_split(dataset_root=root, confirm_duplicates_reviewed=True)

            # 4. Missing duplicate member (<2 members) and dangling nonexistent member
            too_short = dict(
                valid_payload,
                groups=[{"group_id": "DUP-0001", "members": [valid_payload["groups"][0]["members"][0]]}],
            )
            manifest_file.write_text(json.dumps(too_short), encoding="utf-8")
            with self.assertRaises(SplitGuardError):
                run_dataset_split(dataset_root=root, confirm_duplicates_reviewed=True)

            missing_member = dict(
                valid_payload,
                groups=[
                    {
                        "group_id": "DUP-0001",
                        "members": [
                            valid_payload["groups"][0]["members"][0],
                            {"class_name": "pothole", "relative_path": "raw/pothole/does_not_exist.jpg"},
                        ],
                    }
                ],
            )
            manifest_file.write_text(json.dumps(missing_member), encoding="utf-8")
            with self.assertRaises(SplitGuardError):
                run_dataset_split(dataset_root=root, confirm_duplicates_reviewed=True)

            # Duplicate member listed twice inside one group
            self_dup = dict(
                valid_payload,
                groups=[
                    {
                        "group_id": "DUP-0001",
                        "members": [
                            valid_payload["groups"][0]["members"][0],
                            valid_payload["groups"][0]["members"][0],
                        ],
                    }
                ],
            )
            manifest_file.write_text(json.dumps(self_dup), encoding="utf-8")
            with self.assertRaises(SplitGuardError):
                run_dataset_split(dataset_root=root, confirm_duplicates_reviewed=True)

    def test_content_change_with_preserved_size_and_mtime_invalidates_fingerprint(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "civic_issues"
            _create_empty_dataset_tree(root)

            # Create fixed-size uncompressed-like PNG or modify 1 valid byte cleanly in valid image
            # Here we build two valid PNG images or pad trailing comment/payload to exact same byte length
            img_path = root / "raw" / "pothole" / "sample.jpg"
            _save_bgr(img_path, _make_textured_array(41, 320, 240))
            orig_bytes = img_path.read_bytes()
            orig_stat = img_path.stat()

            run_duplicate_detection(dataset_root=root, threshold=5)

            # Flip 1 byte inside entropy-coded JPEG body near midpoint while keeping exact size & mtime
            mid = len(orig_bytes) // 2
            flipped_byte = bytes([orig_bytes[mid] ^ 0x01])
            tampered = orig_bytes[:mid] + flipped_byte + orig_bytes[mid + 1 :]
            # Confirm image still decodes cleanly by constructing a second valid JPEG padded to exact size if needed
            alt_tmp = Path(tmp) / "alt.jpg"
            _save_bgr(alt_tmp, _make_textured_array(42, 320, 240))
            alt_bytes = alt_tmp.read_bytes()
            # Match byte lengths cleanly using JPEG comment/trailing padding safely inside larger size
            max_len = max(len(orig_bytes), len(alt_bytes))
            img_path.write_bytes(orig_bytes + b"\x00" * (max_len - len(orig_bytes)))
            os.utime(img_path, ns=(orig_stat.st_atime_ns, orig_stat.st_mtime_ns))

            # Re-run dedup on padded baseline, then swap bytes with identical size & identical mtime_ns
            run_duplicate_detection(dataset_root=root, threshold=5)
            baseline_stat = img_path.stat()

            new_payload = alt_bytes + b"\x00" * (max_len - len(alt_bytes))
            self.assertEqual(len(new_payload), baseline_stat.st_size)
            img_path.write_bytes(new_payload)
            os.utime(img_path, ns=(baseline_stat.st_atime_ns, baseline_stat.st_mtime_ns))

            after_stat = img_path.stat()
            self.assertEqual(after_stat.st_size, baseline_stat.st_size)
            self.assertEqual(after_stat.st_mtime_ns, baseline_stat.st_mtime_ns)

            # Fingerprint must STILL detect the content change!
            with self.assertRaises(SplitGuardError):
                run_dataset_split(dataset_root=root, dry_run=True)

    def test_directory_dry_run_and_non_standard_format_safeguards(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "civic_issues"
            _create_empty_dataset_tree(root)
            _populate_clean_raw(root, {"pothole": 10})
            run_duplicate_detection(dataset_root=root, threshold=5)

            # 1. Stray file directly in train/ blocks BOTH real split AND --dry-run
            (root / "train" / "stray.txt").write_text("stray", encoding="utf-8")
            with self.assertRaises(SplitGuardError):
                run_dataset_split(dataset_root=root, dry_run=True)
            with self.assertRaises(SplitGuardError):
                run_dataset_split(dataset_root=root, dry_run=False)

            # --dry-run with confirm_overwrite=True reports conflict count without modifying files
            dry_confirm = run_dataset_split(
                dataset_root=root, confirm_overwrite=True, dry_run=True
            )
            self.assertEqual(dry_confirm["existing_files_replaced"], 1)
            self.assertTrue((root / "train" / "stray.txt").is_file())
            (root / "train" / "stray.txt").unlink()

            # 2. Unexpected class dir in val/ blocks split even if empty
            (root / "val" / "unexpected_class").mkdir(parents=True, exist_ok=True)
            with self.assertRaises(SplitGuardError):
                run_dataset_split(dataset_root=root, dry_run=True)
            (root / "val" / "unexpected_class").rmdir()

            # 3. Non-standard image format (.bmp) in raw/ is rejected during split
            _save_bgr(root / "raw" / "garbage" / "legacy.bmp", _make_textured_array(88, 320, 240), "BMP")
            run_duplicate_detection(dataset_root=root, threshold=5)
            with self.assertRaises(SplitGuardError):
                run_dataset_split(dataset_root=root, dry_run=True)

    def test_atomic_staging_copy_failure_swap_rollback_and_replacement(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "civic_issues"
            _create_empty_dataset_tree(root)
            raw_hashes = _populate_clean_raw(root, {"pothole": 10, "garbage": 10})
            run_duplicate_detection(dataset_root=root, threshold=5)

            # Initial valid split
            first_split = run_dataset_split(dataset_root=root, seed=42)
            self.assertEqual(first_split["class_summary"]["pothole"]["train"], 7)

            # Record existing split file snapshot before replacement attempts
            before_split_files = {
                p.relative_to(root).as_posix(): compute_sha256(p)
                for s in ("train", "val", "test")
                for p in (root / s).rglob("*")
                if p.is_file()
            }

            # 1. Simulated copy failure during staging preserves existing valid split untouched
            real_copy = dataset_split._copy_preserving_filename
            call_count = {"n": 0}

            def failing_copy(src: Path, dest_dir: Path) -> Path:
                call_count["n"] += 1
                if call_count["n"] >= 5:
                    raise OSError("Simulated disk write failure mid-staging")
                return real_copy(src, dest_dir)

            with mock.patch.object(dataset_split, "_copy_preserving_filename", side_effect=failing_copy):
                with self.assertRaises(OSError):
                    run_dataset_split(dataset_root=root, seed=99, confirm_overwrite=True)

            after_copy_fail_files = {
                p.relative_to(root).as_posix(): compute_sha256(p)
                for s in ("train", "val", "test")
                for p in (root / s).rglob("*")
                if p.is_file()
            }
            self.assertEqual(after_copy_fail_files, before_split_files)
            self.assertFalse((root / "tmp").exists())

            # 2. Simulated os.replace failure mid-swap triggers rollback and restores prior split
            real_replace = os.replace
            replace_calls = {"n": 0}

            def failing_install_replace(src, dst):
                replace_calls["n"] += 1
                # Fail after backups complete + 1st new split ("train") moved into root
                if replace_calls["n"] == 5:
                    raise OSError("Simulated directory swap error")
                return real_replace(src, dst)

            with mock.patch("dataset_split.os.replace", side_effect=failing_install_replace):
                with self.assertRaises(OSError):
                    run_dataset_split(dataset_root=root, seed=99, confirm_overwrite=True)

            after_swap_fail_files = {
                p.relative_to(root).as_posix(): compute_sha256(p)
                for s in ("train", "val", "test")
                for p in (root / s).rglob("*")
                if p.is_file()
            }
            self.assertEqual(after_swap_fail_files, before_split_files)
            self.assertFalse((root / "tmp").exists())

            # 3. Successful staged replacement with new seed updates split & preserves raw originals
            replaced = run_dataset_split(dataset_root=root, seed=99, confirm_overwrite=True)
            self.assertEqual(replaced["existing_files_replaced"], 20)
            self.assertEqual(replaced["class_summary"]["pothole"]["train"], 7)
            self.assertFalse((root / "tmp").exists())

            for raw_path, expected_sha in raw_hashes.items():
                self.assertTrue(raw_path.is_file())
                self.assertEqual(compute_sha256(raw_path), expected_sha)

    def test_report_staging_failure_and_report_install_rollback(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "civic_issues"
            _create_empty_dataset_tree(root)
            _populate_clean_raw(root, {"pothole": 10, "garbage": 10})
            run_duplicate_detection(dataset_root=root, threshold=5)

            initial = run_dataset_split(dataset_root=root, seed=42)
            orig_json_sha = compute_sha256(Path(initial["summary_json"]))
            orig_csv_sha = compute_sha256(Path(initial["summary_csv"]))
            orig_split_snapshot = {
                p.relative_to(root).as_posix(): compute_sha256(p)
                for s in ("train", "val", "test")
                for p in (root / s).rglob("*")
                if p.is_file()
            }

            # 1. Failure while staging JSON or CSV report preserves old splits and old reports
            with mock.patch.object(
                dataset_split,
                "_stage_reports",
                side_effect=OSError("Simulated JSON/CSV staging write failure"),
            ):
                with self.assertRaises(OSError):
                    run_dataset_split(dataset_root=root, seed=99, confirm_overwrite=True)

            self.assertEqual(
                {
                    p.relative_to(root).as_posix(): compute_sha256(p)
                    for s in ("train", "val", "test")
                    for p in (root / s).rglob("*")
                    if p.is_file()
                },
                orig_split_snapshot,
            )
            self.assertEqual(compute_sha256(Path(initial["summary_json"])), orig_json_sha)
            self.assertEqual(compute_sha256(Path(initial["summary_csv"])), orig_csv_sha)
            self.assertFalse((root / "tmp").exists())

            # 2. Failure while installing split_summary.csv (after splits + JSON were installed)
            # triggers rollback of BOTH splits AND split_summary.json/csv
            real_replace = os.replace

            def fail_on_csv_install(src, dst):
                if Path(dst).name == "split_summary.csv" and Path(src).parent.name == "reports":
                    raise OSError("Simulated report install failure")
                return real_replace(src, dst)

            with mock.patch("dataset_split.os.replace", side_effect=fail_on_csv_install):
                with self.assertRaises(OSError):
                    run_dataset_split(dataset_root=root, seed=99, confirm_overwrite=True)

            self.assertEqual(
                {
                    p.relative_to(root).as_posix(): compute_sha256(p)
                    for s in ("train", "val", "test")
                    for p in (root / s).rglob("*")
                    if p.is_file()
                },
                orig_split_snapshot,
            )
            self.assertEqual(compute_sha256(Path(initial["summary_json"])), orig_json_sha)
            self.assertEqual(compute_sha256(Path(initial["summary_csv"])), orig_csv_sha)
            self.assertFalse((root / "tmp").exists())

            # 3. Successful transaction consistently replaces BOTH splits and BOTH reports
            updated = run_dataset_split(dataset_root=root, seed=99, confirm_overwrite=True)
            parsed_json = json.loads(Path(updated["summary_json"]).read_text(encoding="utf-8"))
            self.assertEqual(parsed_json["seed"], 99)
            self.assertEqual(parsed_json["class_summary"], updated["class_summary"])
            with Path(updated["summary_csv"]).open("r", newline="", encoding="utf-8") as handle:
                csv_rows = list(csv.DictReader(handle))
            self.assertEqual(len(csv_rows), len(CLASSES))
            self.assertNotEqual(compute_sha256(Path(updated["summary_json"])), orig_json_sha)

    def test_keyboard_interrupt_rollback_failure_and_cleanup_preservation(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "civic_issues"
            _create_empty_dataset_tree(root)
            _populate_clean_raw(root, {"pothole": 10})
            run_duplicate_detection(dataset_root=root, threshold=5)

            initial = run_dataset_split(dataset_root=root, seed=42)
            orig_json_sha = compute_sha256(Path(initial["summary_json"]))
            orig_split_snapshot = {
                p.relative_to(root).as_posix(): compute_sha256(p)
                for s in ("train", "val", "test")
                for p in (root / s).rglob("*")
                if p.is_file()
            }

            # 1. KeyboardInterrupt mid directory installation cleanly rolls back splits & reports
            real_replace = os.replace
            seen = {"n": 0}

            def interrupt_during_install(src, dst):
                seen["n"] += 1
                # Interrupt after 3 split backups + 2 report backups + "train" installed
                if seen["n"] == 7:
                    raise KeyboardInterrupt("Simulated Ctrl+C mid-swap")
                return real_replace(src, dst)

            with mock.patch("dataset_split.os.replace", side_effect=interrupt_during_install):
                with self.assertRaises(KeyboardInterrupt):
                    run_dataset_split(dataset_root=root, seed=77, confirm_overwrite=True)

            self.assertEqual(
                {
                    p.relative_to(root).as_posix(): compute_sha256(p)
                    for s in ("train", "val", "test")
                    for p in (root / s).rglob("*")
                    if p.is_file()
                },
                orig_split_snapshot,
            )
            self.assertEqual(compute_sha256(Path(initial["summary_json"])), orig_json_sha)
            self.assertFalse((root / "tmp").exists())

            # 2. Rollback failure preserves backup workspace & raises SplitTransactionError
            call_state = {"install_fail": False}

            def fail_swap_and_fail_rollback(src, dst):
                dst_path = Path(dst)
                # Trigger failure during report install, then fail restoring backup "val"
                if dst_path.name == "split_summary.csv" and Path(src).parent.name == "reports":
                    call_state["install_fail"] = True
                    raise OSError("Simulated install failure")
                if call_state["install_fail"] and dst_path == root / "val":
                    raise PermissionError("Simulated lock during rollback")
                return real_replace(src, dst)

            with mock.patch("dataset_split.os.replace", side_effect=fail_swap_and_fail_rollback):
                with self.assertRaises(SplitTransactionError):
                    run_dataset_split(dataset_root=root, seed=77, confirm_overwrite=True)

            # Recovery backup workspace MUST still exist with original backed-up "val" split!
            tx_dirs = list((root / "tmp").glob("split_tx_*"))
            self.assertEqual(len(tx_dirs), 1)
            preserved_backup = tx_dirs[0] / "backup" / "val" / "pothole"
            self.assertTrue(preserved_backup.is_dir())
            self.assertGreater(len(list(preserved_backup.glob("*.jpg"))), 0)

        # Clean sibling dataset test for cleanup failure preservation on commit and failed rollback
        with tempfile.TemporaryDirectory() as tmp2:
            root2 = Path(tmp2) / "civic_issues"
            _create_empty_dataset_tree(root2)
            _populate_clean_raw(root2, {"pothole": 10})
            run_duplicate_detection(dataset_root=root2, threshold=5)
            run_dataset_split(dataset_root=root2, seed=42)

            real_rmtree = dataset_split.shutil.rmtree
            real_replace = os.replace

            # Cleanup fails after successful commit -> live split & reports remain intact + cleanup_warning
            with mock.patch.object(
                dataset_split.shutil,
                "rmtree",
                side_effect=PermissionError("Simulated Windows temp lock"),
            ):
                committed = run_dataset_split(
                    dataset_root=root2, seed=55, confirm_overwrite=True
                )
            self.assertIn("cleanup_warning", committed)
            self.assertTrue(Path(committed["summary_json"]).is_file())
            self.assertTrue(Path(committed["summary_csv"]).is_file())
            # Clean leftover tx dir from tmp2 manually before next assertion
            for left in (root2 / "tmp").glob("split_tx_*"):
                real_rmtree(left)

            # Cleanup failure during failed rollback preserves recovery backup data
            with mock.patch.object(
                dataset_split.shutil,
                "rmtree",
                side_effect=PermissionError("Simulated rmtree error"),
            ):
                def fail_and_lock_restore(src, dst):
                    if Path(dst).name == "split_summary.csv" and Path(src).parent.name == "reports":
                        raise OSError("Simulated report failure")
                    if "backup" in Path(src).parts and Path(dst) == root2 / "train":
                        raise PermissionError("Rollback blocked")
                    return real_replace(src, dst)

                with mock.patch("dataset_split.os.replace", side_effect=fail_and_lock_restore):
                    with self.assertRaises(SplitTransactionError):
                        run_dataset_split(dataset_root=root2, seed=66, confirm_overwrite=True)

            preserved_backups = list((root2 / "tmp").glob("split_tx_*/backup/train"))
            self.assertTrue(len(preserved_backups) >= 1)

    def test_unsafe_raw_symlinks_rejected_before_audit_dedup_and_split(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            outside_file = base / "outside_secret.jpg"
            _save_bgr(outside_file, _make_textured_array(123, 320, 240))

            root = base / "civic_issues"
            _create_empty_dataset_tree(root)
            _populate_clean_raw(root, {"pothole": 3})

            link_path = root / "raw" / "pothole" / "external_link.jpg"
            created_real_symlink = False
            try:
                os.symlink(outside_file, link_path)
                created_real_symlink = True
            except OSError:
                # Windows without Developer Mode blocks os.symlink (WinError 1314)
                link_path.write_bytes(b"placeholder")

            if created_real_symlink:
                with self.assertRaises(UnsafeSymlinkError):
                    iter_raw_files(root, CLASSES)
                with self.assertRaises(UnsafeSymlinkError):
                    run_dataset_audit(dataset_root=root)
                with self.assertRaises(UnsafeSymlinkError):
                    run_duplicate_detection(dataset_root=root)
                with self.assertRaises(SplitGuardError):
                    run_dataset_split(dataset_root=root, dry_run=True)
            else:
                real_is_symlink = Path.is_symlink
                real_resolve = Path.resolve

                def fake_is_symlink(self_path: Path) -> bool:
                    if self_path == link_path:
                        return True
                    return real_is_symlink(self_path)

                def fake_resolve(self_path: Path, strict: bool = False) -> Path:
                    if self_path == link_path:
                        return outside_file
                    return real_resolve(self_path, strict=strict)

                with mock.patch.object(Path, "is_symlink", fake_is_symlink):
                    with mock.patch.object(Path, "resolve", fake_resolve):
                        with self.assertRaises(UnsafeSymlinkError) as ctx:
                            iter_raw_files(root, CLASSES)
                        self.assertIn("outside dataset root", str(ctx.exception))
                        with self.assertRaises(UnsafeSymlinkError):
                            run_dataset_audit(dataset_root=root)
                        with self.assertRaises(UnsafeSymlinkError):
                            run_duplicate_detection(dataset_root=root)
                        with self.assertRaises(SplitGuardError):
                            run_dataset_split(dataset_root=root, dry_run=True)

    def test_junction_detection_and_internal_or_directory_symlinks(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            outside_dir = base / "outside_dir"
            outside_dir.mkdir()
            _save_bgr(outside_dir / "external.jpg", _make_textured_array(201, 320, 240))

            root = base / "civic_issues"
            _create_empty_dataset_tree(root)
            _populate_clean_raw(root, {"pothole": 2, "garbage": 1})

            junction_subdir = root / "raw" / "pothole" / "junction_sub"
            junction_subdir.mkdir()
            _save_bgr(junction_subdir / "hidden.jpg", _make_textured_array(202, 320, 240))

            # 1. Path.is_junction() returning True rejects safely without descending into target
            real_is_junction = getattr(Path, "is_junction", None)
            walked_dirs: list[Path] = []
            real_walk = os.walk

            def spy_walk(top, *args, **kwargs):
                walked_dirs.append(Path(top))
                return real_walk(top, *args, **kwargs)

            def fake_junction_true(self_path: Path) -> bool:
                if self_path == junction_subdir:
                    return True
                return bool(real_is_junction(self_path)) if callable(real_is_junction) else False

            with mock.patch("dataset_utils.os.walk", side_effect=spy_walk):
                with mock.patch.object(Path, "is_junction", fake_junction_true, create=True):
                    with self.assertRaises(UnsafeSymlinkError) as ctx:
                        iter_raw_files(root, CLASSES)
                    self.assertIn("junction_sub", str(ctx.exception))
                    with self.assertRaises(UnsafeSymlinkError):
                        run_dataset_audit(dataset_root=root)
                    with self.assertRaises(UnsafeSymlinkError):
                        run_duplicate_detection(dataset_root=root)
                    with self.assertRaises(SplitGuardError):
                        run_dataset_split(dataset_root=root, dry_run=True)

            # Confirm os.walk never descended into the junction directory itself
            self.assertNotIn(junction_subdir, walked_dirs)

            # 2. Path.is_junction() returning False allows normal traversal when not a symlink
            def fake_junction_false(self_path: Path) -> bool:
                return False

            with mock.patch.object(Path, "is_junction", fake_junction_false, create=True):
                with mock.patch.object(Path, "is_symlink", return_value=False):
                    discovered = iter_raw_files(root, CLASSES)
                    self.assertEqual(len(discovered), 4)
                    audit_res = run_dataset_audit(dataset_root=root)
                    self.assertEqual(audit_res["total_files"], 4)

            # 3. Path.is_junction() raising OSError fails safely (does not return False silently)
            def fake_junction_oserror(self_path: Path) -> bool:
                if self_path == junction_subdir:
                    raise OSError("Simulated Windows reparse-point query failure")
                return bool(real_is_junction(self_path)) if callable(real_is_junction) else False

            with mock.patch.object(Path, "is_junction", fake_junction_oserror, create=True):
                with self.assertRaises(UnsafeSymlinkError) as err_ctx:
                    iter_raw_files(root, CLASSES)
                self.assertIn("junction safety", str(err_ctx.exception))
                self.assertIn(str(junction_subdir), str(err_ctx.exception))
                with self.assertRaises(UnsafeSymlinkError):
                    run_dataset_audit(dataset_root=root)
                with self.assertRaises(UnsafeSymlinkError):
                    run_duplicate_detection(dataset_root=root)
                with self.assertRaises(SplitGuardError):
                    run_dataset_split(dataset_root=root, dry_run=True)

            # 4. Internal symlink inside raw dataset (resolving within dataset root) is rejected
            internal_target = root / "raw" / "garbage" / "garbage_00.jpg"
            internal_link = root / "raw" / "pothole" / "internal_link.jpg"
            internal_link.write_bytes(b"internal_link_marker")
            real_is_symlink = Path.is_symlink
            real_resolve = Path.resolve

            def fake_internal_symlink(self_path: Path) -> bool:
                if self_path == internal_link:
                    return True
                return real_is_symlink(self_path)

            def fake_internal_resolve(self_path: Path, strict: bool = False) -> Path:
                if self_path == internal_link:
                    return internal_target
                return real_resolve(self_path, strict=strict)

            with mock.patch.object(Path, "is_symlink", fake_internal_symlink):
                with mock.patch.object(Path, "resolve", fake_internal_resolve):
                    with self.assertRaises(UnsafeSymlinkError) as int_ctx:
                        iter_raw_files(root, CLASSES)
                    self.assertIn("inside raw dataset directory", str(int_ctx.exception))
                    with self.assertRaises(SplitGuardError):
                        run_dataset_split(dataset_root=root, dry_run=True)

            internal_link.unlink()

            # 5. Symlinked raw/ or raw/<class>/ directory is rejected WITHOUT traversing target
            symlinked_class_dir = root / "raw" / "tree_hazard"
            walked_on_dir_link: list[Path] = []

            def spy_walk_dir(top, *args, **kwargs):
                walked_on_dir_link.append(Path(top))
                return real_walk(top, *args, **kwargs)

            def fake_class_dir_symlink(self_path: Path) -> bool:
                if self_path == symlinked_class_dir:
                    return True
                return real_is_symlink(self_path)

            def fake_class_dir_resolve(self_path: Path, strict: bool = False) -> Path:
                if self_path == symlinked_class_dir:
                    return outside_dir
                return real_resolve(self_path, strict=strict)

            with mock.patch("dataset_utils.os.walk", side_effect=spy_walk_dir):
                with mock.patch.object(Path, "is_symlink", fake_class_dir_symlink):
                    with mock.patch.object(Path, "resolve", fake_class_dir_resolve):
                        with self.assertRaises(UnsafeSymlinkError):
                            iter_raw_files(root, CLASSES)
                        with self.assertRaises(SplitGuardError):
                            run_dataset_split(dataset_root=root, dry_run=True)
            self.assertNotIn(symlinked_class_dir, walked_on_dir_link)
            self.assertNotIn(outside_dir, walked_on_dir_link)

            # Also verify symlinked raw/ root itself is rejected without walking any class dirs
            walked_on_raw_link: list[Path] = []
            raw_root = root / "raw"

            def spy_walk_raw(top, *args, **kwargs):
                walked_on_raw_link.append(Path(top))
                return real_walk(top, *args, **kwargs)

            def fake_raw_root_symlink(self_path: Path) -> bool:
                if self_path == raw_root:
                    return True
                return real_is_symlink(self_path)

            with mock.patch("dataset_utils.os.walk", side_effect=spy_walk_raw):
                with mock.patch.object(Path, "is_symlink", fake_raw_root_symlink):
                    with self.assertRaises(UnsafeSymlinkError):
                        iter_raw_files(root, CLASSES)
            self.assertEqual(walked_on_raw_link, [])

    def test_interrupt_immediately_after_backup_replace_recovers_all_data(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "civic_issues"
            _create_empty_dataset_tree(root)
            _populate_clean_raw(root, {"pothole": 10, "garbage": 10})
            run_duplicate_detection(dataset_root=root, threshold=5)

            initial = run_dataset_split(dataset_root=root, seed=42)
            orig_json_sha = compute_sha256(Path(initial["summary_json"]))
            orig_csv_sha = compute_sha256(Path(initial["summary_csv"]))
            orig_split_snapshot = {
                p.relative_to(root).as_posix(): compute_sha256(p)
                for s in ("train", "val", "test")
                for p in (root / s).rglob("*")
                if p.is_file()
            }

            real_replace = os.replace

            # 1. KeyboardInterrupt immediately after os.replace moves "val" into backup
            #    (before backed_up_splits.append("val") can execute)
            def interrupt_right_after_split_backup(src, dst):
                dst_path = Path(dst)
                res = real_replace(src, dst)
                if dst_path.name == "val" and dst_path.parent.name == "backup":
                    raise KeyboardInterrupt("Interrupted immediately after backing up val")
                return res

            with mock.patch("dataset_split.os.replace", side_effect=interrupt_right_after_split_backup):
                with self.assertRaises(KeyboardInterrupt):
                    run_dataset_split(dataset_root=root, seed=99, confirm_overwrite=True)

            # Original val (plus train/test & reports) MUST be fully restored from filesystem scan
            self.assertEqual(
                {
                    p.relative_to(root).as_posix(): compute_sha256(p)
                    for s in ("train", "val", "test")
                    for p in (root / s).rglob("*")
                    if p.is_file()
                },
                orig_split_snapshot,
            )
            self.assertEqual(compute_sha256(Path(initial["summary_json"])), orig_json_sha)
            self.assertEqual(compute_sha256(Path(initial["summary_csv"])), orig_csv_sha)
            self.assertFalse((root / "tmp").exists())

            # 2. KeyboardInterrupt immediately after os.replace moves split_summary.json into backup
            #    (before backed_up_reports.append("split_summary.json") can execute)
            def interrupt_right_after_report_backup(src, dst):
                dst_path = Path(dst)
                res = real_replace(src, dst)
                if (
                    dst_path.name == "split_summary.json"
                    and dst_path.parent.name == "reports"
                    and dst_path.parent.parent.name == "backup"
                ):
                    raise KeyboardInterrupt("Interrupted immediately after backing up split_summary.json")
                return res

            with mock.patch("dataset_split.os.replace", side_effect=interrupt_right_after_report_backup):
                with self.assertRaises(KeyboardInterrupt):
                    run_dataset_split(dataset_root=root, seed=99, confirm_overwrite=True)

            self.assertEqual(
                {
                    p.relative_to(root).as_posix(): compute_sha256(p)
                    for s in ("train", "val", "test")
                    for p in (root / s).rglob("*")
                    if p.is_file()
                },
                orig_split_snapshot,
            )
            self.assertEqual(compute_sha256(Path(initial["summary_json"])), orig_json_sha)
            self.assertEqual(compute_sha256(Path(initial["summary_csv"])), orig_csv_sha)
            self.assertFalse((root / "tmp").exists())

            # 3. If rollback of an untracked backup entry ALSO fails (or an untracked entry remains
            #    in backup), transaction raises SplitTransactionError and preserves the entire backup
            def interrupt_after_backup_and_block_restore(src, dst):
                src_path = Path(src)
                dst_path = Path(dst)
                # Interrupt right after moving split_summary.csv into backup (untracked)
                if (
                    dst_path.name == "split_summary.csv"
                    and dst_path.parent.name == "reports"
                    and dst_path.parent.parent.name == "backup"
                ):
                    real_replace(src, dst)
                    # Also inject an untracked stray entry in backup to ensure full scan catches it
                    (dst_path.parent.parent / "untracked_marker.txt").write_text("keep_me", encoding="utf-8")
                    raise KeyboardInterrupt("Interrupted after moving report to backup")
                if dst_path.name == "split_summary.csv" and "backup" in src_path.parts:
                    raise PermissionError("Simulated report restore lock")
                return real_replace(src, dst)

            with mock.patch("dataset_split.os.replace", side_effect=interrupt_after_backup_and_block_restore):
                with self.assertRaises(SplitTransactionError):
                    run_dataset_split(dataset_root=root, seed=99, confirm_overwrite=True)

            tx_dirs = list((root / "tmp").glob("split_tx_*"))
            self.assertEqual(len(tx_dirs), 1)
            self.assertTrue((tx_dirs[0] / "backup" / "reports" / "split_summary.csv").is_file())
            self.assertTrue((tx_dirs[0] / "backup" / "untracked_marker.txt").is_file())

    def test_backup_workspace_junctions_and_inspection_errors_preserve_recovery(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp) / "civic_issues"
            _create_empty_dataset_tree(root)
            _populate_clean_raw(root, {"pothole": 10})
            run_duplicate_detection(dataset_root=root, threshold=5)
            run_dataset_split(dataset_root=root, seed=42)

            # Direct unit verification of _list_remaining_backup_entries()
            backup_root = Path(tmp) / "direct_backup"
            reports_dir = backup_root / "reports"
            nested_junction = reports_dir / "nested_junction"
            nested_junction.mkdir(parents=True, exist_ok=True)
            (nested_junction / "hidden.txt").write_text("do_not_traverse", encoding="utf-8")

            real_is_junction = getattr(Path, "is_junction", None)
            real_walk = os.walk

            # 1a. Junction at backup/reports is detected immediately & NEVER traversed
            walked_paths: list[Path] = []

            def spy_walk(top, *args, **kwargs):
                for cur, dirs, files in real_walk(top, *args, **kwargs):
                    walked_paths.append(Path(cur))
                    yield cur, dirs, files

            def fake_reports_junction(self_path: Path) -> bool:
                if self_path == reports_dir:
                    return True
                return bool(real_is_junction(self_path)) if callable(real_is_junction) else False

            with mock.patch("dataset_split.os.walk", side_effect=spy_walk):
                with mock.patch.object(Path, "is_junction", fake_reports_junction, create=True):
                    remaining = dataset_split._list_remaining_backup_entries(backup_root)
            self.assertEqual(remaining, [reports_dir])
            self.assertNotIn(reports_dir, walked_paths)
            self.assertNotIn(nested_junction, walked_paths)

            # 1b. Junction inside backup/reports is detected immediately & NEVER traversed
            walked_nested: list[Path] = []

            def spy_walk_nested(top, *args, **kwargs):
                for cur, dirs, files in real_walk(top, *args, **kwargs):
                    walked_nested.append(Path(cur))
                    yield cur, dirs, files

            def fake_nested_junction(self_path: Path) -> bool:
                if self_path == nested_junction:
                    return True
                return bool(real_is_junction(self_path)) if callable(real_is_junction) else False

            with mock.patch("dataset_split.os.walk", side_effect=spy_walk_nested):
                with mock.patch.object(Path, "is_junction", fake_nested_junction, create=True):
                    remaining_nested = dataset_split._list_remaining_backup_entries(backup_root)
            self.assertEqual(remaining_nested, [nested_junction])
            self.assertIn(reports_dir, walked_nested)
            self.assertNotIn(nested_junction, walked_nested)

            # 1c. Filesystem inspection error during backup scanning fails verification (never empty)
            def failing_scandir_walk(top, topdown=True, onerror=None, followlinks=False):
                if onerror is not None:
                    onerror(PermissionError("Simulated scandir access denied"))
                return iter(())

            with mock.patch("dataset_split.os.walk", side_effect=failing_scandir_walk):
                with self.assertRaises(PermissionError):
                    dataset_split._list_remaining_backup_entries(backup_root)

            def fake_junction_err(self_path: Path) -> bool:
                if self_path == reports_dir:
                    raise OSError("Simulated Windows junction stat error")
                return bool(real_is_junction(self_path)) if callable(real_is_junction) else False

            with mock.patch.object(Path, "is_junction", fake_junction_err, create=True):
                with self.assertRaises(UnsafeSymlinkError):
                    dataset_split._list_remaining_backup_entries(backup_root)

            # Full transaction tests ensuring transaction workspace is preserved in all 3 cases
            real_replace = os.replace

            # 2a. Full transaction: junction at backup/reports preserves transaction workspace
            def tx_junction_at_backup_reports(self_path: Path) -> bool:
                if self_path.name == "reports" and self_path.parent.name == "backup":
                    return True
                return bool(real_is_junction(self_path)) if callable(real_is_junction) else False

            def fail_csv_install(src, dst):
                if (
                    Path(dst).name == "split_summary.csv"
                    and "staged" in Path(src).parts
                ):
                    raise OSError("Simulated swap failure")
                return real_replace(src, dst)

            with mock.patch.object(Path, "is_junction", tx_junction_at_backup_reports, create=True):
                with mock.patch("dataset_split.os.replace", side_effect=fail_csv_install):
                    with self.assertRaises(SplitTransactionError):
                        run_dataset_split(dataset_root=root, seed=99, confirm_overwrite=True)

            tx_dirs = list((root / "tmp").glob("split_tx_*"))
            self.assertEqual(len(tx_dirs), 1)
            self.assertTrue((tx_dirs[0] / "backup" / "reports").is_dir())
            self.assertTrue((root / "reports" / "split_summary.json").is_file())
            self.assertTrue((root / "reports" / "split_summary.csv").is_file())

        # Clean isolated datasets for remaining full-transaction scenarios
        for scenario in ("junction_inside_reports", "inspection_error"):
            with tempfile.TemporaryDirectory() as tmp_s:
                root_s = Path(tmp_s) / "civic_issues"
                _create_empty_dataset_tree(root_s)
                _populate_clean_raw(root_s, {"pothole": 10})
                run_duplicate_detection(dataset_root=root_s, threshold=5)
                run_dataset_split(dataset_root=root_s, seed=42)
                real_replace = os.replace
                real_is_junction = getattr(Path, "is_junction", None)

                if scenario == "junction_inside_reports":
                    def swap_with_nested_junction(src, dst):
                        dst_path = Path(dst)
                        res = real_replace(src, dst)
                        if (
                            dst_path.name == "split_summary.csv"
                            and dst_path.parent.name == "reports"
                            and dst_path.parent.parent.name == "backup"
                        ):
                            jdir = dst_path.parent / "nested_junction"
                            jdir.mkdir(exist_ok=True)
                            (jdir / "marker.txt").write_text("junction_target", encoding="utf-8")
                        return res

                    def fail_install_with_nested_junction(src, dst):
                        if (
                            Path(dst).name == "split_summary.csv"
                            and "staged" in Path(src).parts
                        ):
                            raise OSError("Simulated swap failure")
                        return swap_with_nested_junction(src, dst)

                    def detect_nested_junction(self_path: Path) -> bool:
                        if self_path.name == "nested_junction" and "backup" in self_path.parts:
                            return True
                        return bool(real_is_junction(self_path)) if callable(real_is_junction) else False

                    with mock.patch.object(Path, "is_junction", detect_nested_junction, create=True):
                        with mock.patch("dataset_split.os.replace", side_effect=fail_install_with_nested_junction):
                            with self.assertRaises(SplitTransactionError):
                                run_dataset_split(dataset_root=root_s, seed=88, confirm_overwrite=True)

                    tx_dirs = list((root_s / "tmp").glob("split_tx_*"))
                    self.assertEqual(len(tx_dirs), 1)
                    self.assertTrue((tx_dirs[0] / "backup" / "reports" / "nested_junction" / "marker.txt").is_file())
                else:
                    def fail_install(src, dst):
                        if (
                            Path(dst).name == "split_summary.csv"
                            and "staged" in Path(src).parts
                        ):
                            raise OSError("Simulated swap failure")
                        return real_replace(src, dst)

                    def error_on_backup_scan(self_path: Path) -> bool:
                        if "backup" in self_path.parts:
                            raise OSError("Simulated reparse-point inspection error")
                        return bool(real_is_junction(self_path)) if callable(real_is_junction) else False

                    with mock.patch.object(Path, "is_junction", error_on_backup_scan, create=True):
                        with mock.patch("dataset_split.os.replace", side_effect=fail_install):
                            with self.assertRaises(SplitTransactionError):
                                run_dataset_split(dataset_root=root_s, seed=88, confirm_overwrite=True)

                    tx_dirs = list((root_s / "tmp").glob("split_tx_*"))
                    self.assertEqual(len(tx_dirs), 1)
                    self.assertTrue((tx_dirs[0] / "backup").is_dir())
                    self.assertTrue((root_s / "train" / "pothole").is_dir())
                    self.assertTrue((root_s / "reports" / "split_summary.json").is_file())


if __name__ == "__main__":
    unittest.main(verbosity=2)
