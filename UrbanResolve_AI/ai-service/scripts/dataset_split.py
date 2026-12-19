"""
Reproducible, leakage-safe dataset splitting utility for UrbanResolve AI.

Performs 70:15:15 (`train` / `val` / `test`) class-wise copying from
`<dataset-root>/raw/<class>/` into `<dataset-root>/{train,val,test}/<class>/`.

Safety guarantees:
1. Requires up-to-date deduplication (`duplicate_groups.json` matching current `raw/`
   via SHA-256 content hashes).
2. Validates duplicate-manifest schema strictly (`reviewed` bool, `duplicate_group_count`
   non-bool int matching `groups`, valid distinct members present in `raw/`).
3. Refuses to run if duplicate groups remain unreviewed (CLI confirmation never
   bypasses malformed or inconsistent manifests).
4. Refuses to overwrite non-empty `train/`, `val/`, or `test/` trees (including
   stray root files and unexpected folders) unless `--confirm-overwrite` is passed,
   and reports overwrite conflicts accurately during `--dry-run`.
5. Rejects unsupported, corrupted, format-mismatched, or non-standard image formats.
6. Keeps every duplicate / near-duplicate group entirely in the same split.
7. Stages and SHA-256 verifies all copied outputs in temporary staging directories
   with backup/rollback before replacing existing split folders, keeping `raw/` untouched.
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import random
import shutil
import stat
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath

from dataset_utils import (
    CLASSES,
    UnionFind,
    UnsafeSymlinkError,
    _is_symlink_or_junction,
    assert_no_raw_symlinks,
    compute_raw_inventory_fingerprint,
    compute_sha256,
    inspect_image_file,
    iter_raw_files,
    resolve_dataset_root,
)

SPLITS: tuple[str, str, str] = ("train", "val", "test")
REPORT_FILENAMES: tuple[str, str] = ("split_summary.json", "split_summary.csv")


class SplitGuardError(RuntimeError):
    """Raised when pre-split safety or integrity checks fail."""


class SplitTransactionError(SplitGuardError):
    """
    Raised when split swap rollback or recovery fails and the backup transaction
    workspace has been preserved on disk for manual recovery.
    """


def _validate_ratios(train_ratio: float, val_ratio: float, test_ratio: float) -> None:
    if any(r <= 0.0 for r in (train_ratio, val_ratio, test_ratio)):
        raise ValueError("All split ratios (train, val, test) must be strictly positive.")
    total = train_ratio + val_ratio + test_ratio
    if abs(total - 1.0) > 1e-6:
        raise ValueError(f"Split ratios must sum to 1.0 (got {total:.6f}).")


def _inspect_existing_split_outputs(
    root: Path,
    confirm_overwrite: bool,
) -> dict[str, list[Path]]:
    """
    Inspect ALL contents of `train/`, `val/`, and `test/` (including stray files
    directly inside split roots and unexpected subdirectories outside `CLASSES`).
    Refuses if any files or unexpected directories exist unless `confirm_overwrite` is True.
    """
    existing_files: list[Path] = []
    unexpected_dirs: list[Path] = []
    canonical_classes = set(CLASSES)

    for split_name in SPLITS:
        split_root = root / split_name
        if not split_root.exists():
            continue
        if split_root.is_file() or split_root.is_symlink():
            existing_files.append(split_root)
            continue

        for child in split_root.iterdir():
            if child.is_dir() and child.name not in canonical_classes:
                unexpected_dirs.append(child)

        for item in split_root.rglob("*"):
            if item.is_file() or item.is_symlink():
                existing_files.append(item)

    if (existing_files or unexpected_dirs) and not confirm_overwrite:
        conflict_parts: list[str] = []
        if existing_files:
            sample_paths = ", ".join(
                p.relative_to(root).as_posix() for p in existing_files[:3]
            )
            conflict_parts.append(
                f"{len(existing_files)} existing file(s) (e.g. {sample_paths})"
            )
        if unexpected_dirs:
            sample_dirs = ", ".join(
                d.relative_to(root).as_posix() for d in unexpected_dirs[:3]
            )
            conflict_parts.append(
                f"{len(unexpected_dirs)} unexpected folder(s) (e.g. {sample_dirs})"
            )
        raise SplitGuardError(
            "Refusing to overwrite existing split contents across train/val/test: "
            + " and ".join(conflict_parts)
            + ". Pass --confirm-overwrite explicitly to replace them."
        )

    return {
        "existing_files": existing_files,
        "unexpected_dirs": unexpected_dirs,
    }


def _is_safe_member_relative_path(raw_path: object) -> bool:
    """Validate that a manifest member path is a clean normalized relative POSIX path."""
    if not isinstance(raw_path, str) or not raw_path.strip() or "\\" in raw_path:
        return False
    if raw_path != raw_path.strip() or raw_path.startswith("/"):
        return False
    posix = PurePosixPath(raw_path)
    if posix.is_absolute() or ".." in posix.parts or "." in posix.parts:
        return False
    return len(posix.parts) >= 3 and posix.parts[0] == "raw"


def _load_and_verify_dedup_manifest(
    root: Path,
    manifest_path: Path,
    confirm_duplicates_reviewed: bool,
    rel_to_class: dict[str, str],
) -> dict:
    """
    Strictly validate deduplication manifest integrity, freshness against SHA-256
    raw inventory, group/member structure, and explicit manual review confirmation.
    """
    if not manifest_path.is_file():
        raise SplitGuardError(
            f"Deduplication review manifest not found at '{manifest_path}'. "
            "Run dataset_deduplicate.py and review duplicate groups before splitting."
        )

    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise SplitGuardError(f"Malformed deduplication manifest JSON: {exc}") from exc

    if not isinstance(manifest, dict):
        raise SplitGuardError(
            "Malformed deduplication manifest: top-level JSON value must be an object."
        )

    # 1. Verify raw inventory SHA-256 fingerprint matches current raw files
    manifest_fp = manifest.get("raw_inventory_fingerprint")
    if not isinstance(manifest_fp, str) or not manifest_fp:
        raise SplitGuardError(
            "Malformed deduplication manifest: missing 'raw_inventory_fingerprint'."
        )

    current_fp = compute_raw_inventory_fingerprint(root, CLASSES)
    if manifest_fp != current_fp:
        raise SplitGuardError(
            "Raw dataset files or contents changed since duplicate_groups.json was generated. "
            "Re-run dataset_deduplicate.py and review before splitting."
        )

    # 2. Validate exact JSON types for 'reviewed', 'duplicate_group_count', and 'groups'
    reviewed = manifest.get("reviewed")
    if not isinstance(reviewed, bool):
        raise SplitGuardError(
            f"Malformed deduplication manifest: 'reviewed' must be a JSON boolean "
            f"(got {type(reviewed).__name__}: {reviewed!r})."
        )

    dup_group_count = manifest.get("duplicate_group_count")
    if (
        not isinstance(dup_group_count, int)
        or isinstance(dup_group_count, bool)
        or dup_group_count < 0
    ):
        raise SplitGuardError(
            f"Malformed deduplication manifest: 'duplicate_group_count' must be a "
            f"non-negative integer (got {dup_group_count!r})."
        )

    groups = manifest.get("groups")
    if not isinstance(groups, list):
        raise SplitGuardError(
            "Malformed deduplication manifest: 'groups' must be a JSON array."
        )

    if dup_group_count != len(groups):
        raise SplitGuardError(
            f"Inconsistent deduplication manifest: 'duplicate_group_count' ({dup_group_count}) "
            f"does not match len(groups) ({len(groups)})."
        )

    # 3. Validate every group and member reference rigorously
    seen_across_groups: set[str] = set()
    for idx, group in enumerate(groups):
        if not isinstance(group, dict):
            raise SplitGuardError(
                f"Malformed deduplication manifest: groups[{idx}] must be an object."
            )

        members = group.get("members")
        if not isinstance(members, list) or len(members) < 2:
            raise SplitGuardError(
                f"Invalid duplicate group at groups[{idx}]: must contain at least 2 members."
            )

        group_member_paths: set[str] = set()
        for m_idx, member in enumerate(members):
            if not isinstance(member, dict):
                raise SplitGuardError(
                    f"Malformed duplicate member at groups[{idx}].members[{m_idx}]: expected object."
                )

            rel_path = member.get("relative_path")
            if not _is_safe_member_relative_path(rel_path):
                raise SplitGuardError(
                    f"Unsafe or invalid member 'relative_path' at groups[{idx}].members[{m_idx}]: {rel_path!r}."
                )

            if rel_path not in rel_to_class:
                raise SplitGuardError(
                    f"Duplicate manifest references missing raw image '{rel_path}' "
                    f"at groups[{idx}].members[{m_idx}]. Re-run dataset_deduplicate.py."
                )

            declared_cls = member.get("class_name")
            if declared_cls is not None and declared_cls != rel_to_class[rel_path]:
                raise SplitGuardError(
                    f"Duplicate member class mismatch for '{rel_path}': "
                    f"manifest declares '{declared_cls}', actual class is '{rel_to_class[rel_path]}'."
                )

            if rel_path in group_member_paths:
                raise SplitGuardError(
                    f"Duplicate group groups[{idx}] lists '{rel_path}' more than once; "
                    "each group must have at least two distinct member paths."
                )
            if rel_path in seen_across_groups:
                raise SplitGuardError(
                    f"Inconsistent manifest: '{rel_path}' appears in multiple separate duplicate groups."
                )

            group_member_paths.add(rel_path)
            seen_across_groups.add(rel_path)

        if len(group_member_paths) < 2:
            raise SplitGuardError(
                f"Duplicate group groups[{idx}] must contain at least two distinct member paths."
            )

    # 4. Require explicit review approval after schema validation passes
    if not reviewed and not confirm_duplicates_reviewed:
        raise SplitGuardError(
            f"{dup_group_count} duplicate group(s) in '{manifest_path}' have not been reviewed "
            "('reviewed': false). Remove unwanted duplicates and re-run dataset_deduplicate.py, "
            "set 'reviewed': true in duplicate_groups.json, or pass --confirm-duplicates-reviewed "
            "to keep reviewed groups isolated in the same split."
        )

    return manifest


def _compute_target_counts(
    total: int,
    ratios: dict[str, float],
) -> dict[str, int]:
    """Compute exact integer train/val/test counts summing to `total`."""
    if total == 0:
        return {s: 0 for s in SPLITS}

    exact = {s: total * ratios[s] for s in SPLITS}
    counts = {s: int(exact[s]) for s in SPLITS}
    remainder = total - sum(counts.values())

    # Distribute remaining samples by largest fractional remainder (train priority on ties)
    order = sorted(
        SPLITS,
        key=lambda s: (-(exact[s] - counts[s]), SPLITS.index(s)),
    )
    for idx in range(remainder):
        counts[order[idx % len(order)]] += 1
    return counts


def _cluster_sort_key(cluster: list[tuple[str, Path]]) -> str:
    return min(path.as_posix() for _, path in cluster)


def _assign_clusters_to_splits(
    clusters: list[list[tuple[str, Path]]],
    ratios: dict[str, float],
    seed: int,
) -> dict[str, list[tuple[str, Path]]]:
    """
    Assign grouped clusters to splits while preserving whole duplicate groups together
    and respecting target `70:15:15` ratios as closely as atomic clusters permit.
    """
    rng = random.Random(seed)

    # Calculate total per-class targets across the whole dataset
    class_totals: dict[str, int] = {cls: 0 for cls in CLASSES}
    for cluster in clusters:
        for cls, _ in cluster:
            class_totals[cls] += 1

    class_targets: dict[str, dict[str, int]] = {
        cls: _compute_target_counts(total, ratios)
        for cls, total in class_totals.items()
    }
    class_assigned: dict[str, dict[str, int]] = {
        cls: {s: 0 for s in SPLITS} for cls in CLASSES
    }
    split_items: dict[str, list[tuple[str, Path]]] = {s: [] for s in SPLITS}

    cross_class_clusters: list[list[tuple[str, Path]]] = []
    per_class_clusters: dict[str, list[list[tuple[str, Path]]]] = {cls: [] for cls in CLASSES}

    for cluster in clusters:
        sorted_cluster = sorted(cluster, key=lambda item: (item[0], item[1].as_posix()))
        cls_set = {cls for cls, _ in sorted_cluster}
        if len(cls_set) > 1:
            cross_class_clusters.append(sorted_cluster)
        else:
            only_cls = next(iter(cls_set))
            per_class_clusters[only_cls].append(sorted_cluster)

    def pick_best_split(cluster: list[tuple[str, Path]]) -> str:
        cluster_class_counts: dict[str, int] = {}
        for cls, _ in cluster:
            cluster_class_counts[cls] = cluster_class_counts.get(cls, 0) + 1

        def split_score(split_name: str) -> tuple[float, float, int]:
            deficit = 0.0
            overflow_penalty = 0.0
            for cls, add_count in cluster_class_counts.items():
                target = class_targets[cls][split_name]
                current = class_assigned[cls][split_name]
                after = current + add_count
                if target == 0:
                    overflow_penalty += add_count * 10.0
                elif after > target:
                    overflow_penalty += (after - target) / max(1, target)
                deficit += (target - current) / max(1, class_totals[cls])
            return (overflow_penalty, -deficit, SPLITS.index(split_name))

        return min(SPLITS, key=split_score)

    # Place cross-class duplicate clusters first so all members stay in one split
    cross_sorted = sorted(cross_class_clusters, key=_cluster_sort_key)
    rng.shuffle(cross_sorted)
    for cluster in cross_sorted:
        chosen = pick_best_split(cluster)
        split_items[chosen].extend(cluster)
        for cls, _ in cluster:
            class_assigned[cls][chosen] += 1

    # Class-wise placement with multi-image duplicate clusters first for tighter fit
    for cls_offset, cls in enumerate(CLASSES):
        cls_rng = random.Random(seed + (cls_offset + 1) * 1009)
        cls_clusters = sorted(per_class_clusters[cls], key=_cluster_sort_key)
        cls_rng.shuffle(cls_clusters)
        cls_clusters.sort(key=len, reverse=True)
        for cluster in cls_clusters:
            chosen = pick_best_split(cluster)
            split_items[chosen].extend(cluster)
            for item_cls, _ in cluster:
                class_assigned[item_cls][chosen] += 1

    return split_items


def _copy_preserving_filename(src: Path, dest_dir: Path) -> Path:
    """Copy `src` into `dest_dir`, disambiguating only if an identical filename exists."""
    dest_dir.mkdir(parents=True, exist_ok=True)
    candidate = dest_dir / src.name
    if not candidate.exists():
        shutil.copy2(src, candidate)
        return candidate

    stem = src.stem
    suffix = src.suffix
    counter = 1
    while True:
        candidate = dest_dir / f"{stem}__{counter}{suffix}"
        if not candidate.exists():
            shutil.copy2(src, candidate)
            return candidate
        counter += 1


def _verify_staged_outputs(
    staging_root: Path,
    copied_records: list[tuple[str, str, Path, Path, int, str]],
    expected_counts: dict[str, dict[str, int]],
) -> None:
    """
    Verify exact file counts, non-missing files, sizes, and SHA-256 digests in staging
    before any existing split folder is modified.
    """
    actual_counts: dict[str, dict[str, int]] = {
        split_name: {cls: 0 for cls in CLASSES} for split_name in SPLITS
    }

    for split_name in SPLITS:
        for cls in CLASSES:
            cls_dir = staging_root / split_name / cls
            if not cls_dir.is_dir():
                raise SplitGuardError(f"Missing staged split directory: {cls_dir}")
            actual_counts[split_name][cls] = sum(
                1 for item in cls_dir.rglob("*") if item.is_file()
            )

    for split_name in SPLITS:
        for cls in CLASSES:
            exp = expected_counts[cls][split_name]
            act = actual_counts[split_name][cls]
            if act != exp:
                raise SplitGuardError(
                    f"Staged count mismatch for {split_name}/{cls}: expected {exp}, got {act}."
                )

    for _, _, _, dest_path, src_size, src_sha256 in copied_records:
        if not dest_path.is_file():
            raise SplitGuardError(f"Staged file missing after copy: {dest_path}")
        if dest_path.stat().st_size != src_size:
            raise SplitGuardError(f"Staged file size mismatch: {dest_path}")
        if compute_sha256(dest_path) != src_sha256:
            raise SplitGuardError(f"Staged file SHA-256 checksum mismatch: {dest_path}")


def _stage_reports(
    staging_reports_dir: Path,
    summary_payload: dict,
    class_summary: dict[str, dict[str, int]],
) -> tuple[Path, Path]:
    """Write split_summary.json and split_summary.csv inside the staging directory."""
    staging_reports_dir.mkdir(parents=True, exist_ok=True)
    staged_json = staging_reports_dir / "split_summary.json"
    staged_csv = staging_reports_dir / "split_summary.csv"

    staged_json.write_text(json.dumps(summary_payload, indent=2), encoding="utf-8")
    with staged_csv.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(
            handle,
            fieldnames=["class_name", "raw", "train", "val", "test", "total_split"],
        )
        writer.writeheader()
        for cls in CLASSES:
            writer.writerow({"class_name": cls, **class_summary[cls]})

    return staged_json, staged_csv


def _verify_staged_reports(
    staging_reports_dir: Path,
    expected_payload: dict,
    expected_class_summary: dict[str, dict[str, int]],
) -> dict[str, str]:
    """
    Verify staged summary JSON and CSV reports exist, parse cleanly, and match
    expected per-class counts before modifying live splits or live reports.
    """
    staged_json = staging_reports_dir / "split_summary.json"
    staged_csv = staging_reports_dir / "split_summary.csv"

    if not staged_json.is_file() or not staged_csv.is_file():
        raise SplitGuardError("Missing staged summary report file(s).")

    try:
        parsed_json = json.loads(staged_json.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise SplitGuardError(f"Staged split_summary.json verification failed: {exc}") from exc

    if (
        not isinstance(parsed_json, dict)
        or parsed_json.get("total_images") != expected_payload.get("total_images")
        or parsed_json.get("class_summary") != expected_class_summary
    ):
        raise SplitGuardError("Staged split_summary.json content mismatch.")

    try:
        with staged_csv.open("r", newline="", encoding="utf-8") as handle:
            rows = list(csv.DictReader(handle))
    except OSError as exc:
        raise SplitGuardError(f"Staged split_summary.csv verification failed: {exc}") from exc

    if len(rows) != len(CLASSES):
        raise SplitGuardError(
            f"Staged split_summary.csv row count mismatch: expected {len(CLASSES)}, got {len(rows)}."
        )

    for row in rows:
        cls = row.get("class_name")
        if cls not in expected_class_summary:
            raise SplitGuardError(f"Unexpected class row in staged CSV: {cls!r}.")
        exp = expected_class_summary[cls]
        for key in ("raw", "train", "val", "test", "total_split"):
            if int(row[key]) != exp[key]:
                raise SplitGuardError(
                    f"Staged split_summary.csv count mismatch for {cls}.{key}."
                )

    return {
        "split_summary.json": compute_sha256(staged_json),
        "split_summary.csv": compute_sha256(staged_csv),
    }


def _raise_walk_error(exc: OSError) -> None:
    """Propagate os.walk directory listing errors so failed scans never report empty."""
    raise exc


def _list_remaining_backup_entries(backup_root: Path) -> list[Path]:
    """
    Scan the entire backup workspace (root, `reports/`, and nested entries) without
    traversing symlinks or Windows NTFS junctions. Raises on any filesystem
    inspection error so failed scans are never treated as an empty backup.
    """
    try:
        st = os.lstat(backup_root)
    except FileNotFoundError:
        return []
    except OSError as exc:
        raise SplitGuardError(
            f"Unable to inspect backup root '{backup_root}': {exc}"
        ) from exc

    if _is_symlink_or_junction(backup_root):
        return [backup_root]

    if not stat.S_ISDIR(st.st_mode):
        return [backup_root]

    backup_reports_dir = backup_root / "reports"
    remaining: list[Path] = []
    for current_root, dirnames, filenames in os.walk(
        backup_root,
        topdown=True,
        onerror=_raise_walk_error,
        followlinks=False,
    ):
        cur_path = Path(current_root)
        safe_dirnames: list[str] = []
        for dname in sorted(dirnames):
            dpath = cur_path / dname
            if _is_symlink_or_junction(dpath):
                remaining.append(dpath)
                continue
            if cur_path == backup_root and dpath != backup_reports_dir:
                remaining.append(dpath)
                continue
            if cur_path != backup_root:
                remaining.append(dpath)
                continue
            safe_dirnames.append(dname)
        dirnames[:] = safe_dirnames

        for fname in sorted(filenames):
            fpath = cur_path / fname
            _is_symlink_or_junction(fpath)
            remaining.append(fpath)

    return remaining


def _rollback_transaction(
    root: Path,
    staging_root: Path,
    staging_reports: Path,
    live_reports_dir: Path,
    backup_root: Path,
    failed_root: Path,
    backed_up_splits: list[str],
    backed_up_reports: list[str],
    installed_splits: list[str],
    installed_reports: list[str],
) -> tuple[bool, list[str]]:
    """
    Discover actual backup and installation state from the filesystem (rather than
    relying solely on in-memory tracking lists) and recover previous split
    directories and summary reports cleanly. Returns `(rollback_succeeded, error_messages)`.
    """
    errors: list[str] = []
    backup_reports_dir = backup_root / "reports"
    failed_reports_dir = failed_root / "reports"

    try:
        failed_root.mkdir(parents=True, exist_ok=True)
        failed_reports_dir.mkdir(parents=True, exist_ok=True)
    except BaseException as exc:
        errors.append(f"Unable to prepare failed-install holding directory '{failed_root}': {exc}")

    # Discover backed-up splits and reports directly from the filesystem without traversing symlinks/junctions
    disk_backup_reports: list[str] = []
    disk_backup_splits: list[str] = []
    try:
        if backup_root.exists() and not _is_symlink_or_junction(backup_root):
            for split_name in SPLITS:
                candidate_split = backup_root / split_name
                if candidate_split.exists() or _is_symlink_or_junction(candidate_split):
                    disk_backup_splits.append(split_name)

            if backup_reports_dir.exists() and not _is_symlink_or_junction(backup_reports_dir):
                for fname in REPORT_FILENAMES:
                    candidate_report = backup_reports_dir / fname
                    if candidate_report.exists() or _is_symlink_or_junction(candidate_report):
                        disk_backup_reports.append(fname)
    except BaseException as exc:
        errors.append(f"Unable to inspect backup entries safely: {exc}")

    reports_to_restore = list(dict.fromkeys([*reversed(backed_up_reports), *disk_backup_reports]))
    splits_to_restore = list(dict.fromkeys([*reversed(backed_up_splits), *disk_backup_splits]))

    # Determine which live reports/splits came from staging using both lists and staging absence
    reports_to_clear: list[str] = []
    for fname in REPORT_FILENAMES:
        staged_report = staging_reports / fname
        moved_from_staging = (
            not staged_report.exists() and not staged_report.is_symlink()
        )
        if fname in installed_reports or fname in reports_to_restore or moved_from_staging:
            reports_to_clear.append(fname)
    for fname in reversed(installed_reports):
        if fname not in reports_to_clear:
            reports_to_clear.append(fname)

    splits_to_clear: list[str] = []
    for split_name in SPLITS:
        staged_split = staging_root / split_name
        moved_from_staging = (
            not staged_split.exists() and not staged_split.is_symlink()
        )
        if split_name in installed_splits or split_name in splits_to_restore or moved_from_staging:
            splits_to_clear.append(split_name)
    for split_name in reversed(installed_splits):
        if split_name not in splits_to_clear:
            splits_to_clear.append(split_name)

    # 1. Remove any newly installed reports off the live reports directory
    for fname in reports_to_clear:
        live_report = live_reports_dir / fname
        try:
            if live_report.exists() or live_report.is_symlink():
                dest = failed_reports_dir / fname
                if failed_reports_dir.is_dir() and not dest.exists() and not dest.is_symlink():
                    os.replace(live_report, dest)
                else:
                    live_report.unlink()
        except BaseException as exc:
            errors.append(f"Failed to clear newly installed report '{live_report}': {exc}")

    # 2. Move partially installed split directories out of root without silent rmtree(ignore_errors=True)
    for split_name in splits_to_clear:
        live_dir = root / split_name
        try:
            if live_dir.exists() or live_dir.is_symlink():
                dest = failed_root / split_name
                if failed_root.is_dir() and not dest.exists() and not dest.is_symlink():
                    os.replace(live_dir, dest)
                elif live_dir.is_dir() and not live_dir.is_symlink():
                    shutil.rmtree(live_dir, ignore_errors=False)
                else:
                    live_dir.unlink()
        except BaseException as exc:
            errors.append(f"Failed to remove newly installed split '{live_dir}': {exc}")

    # 3. Restore all backed-up reports discovered on disk or in tracking lists
    for fname in reports_to_restore:
        backup_report = backup_reports_dir / fname
        live_report = live_reports_dir / fname
        try:
            if backup_report.exists() or backup_report.is_symlink():
                if live_report.exists() or live_report.is_symlink():
                    raise OSError(f"Live report '{live_report}' still blocks restoration.")
                live_reports_dir.mkdir(parents=True, exist_ok=True)
                os.replace(backup_report, live_report)
            if not (live_report.is_file() or live_report.is_symlink()):
                errors.append(f"Restored report missing after rollback: '{live_report}'")
        except BaseException as exc:
            errors.append(f"Failed to restore backed-up report '{fname}': {exc}")

    # 4. Restore all backed-up split directories discovered on disk or in tracking lists
    for split_name in splits_to_restore:
        backup_dir = backup_root / split_name
        live_dir = root / split_name
        try:
            if backup_dir.exists() or backup_dir.is_symlink():
                if live_dir.exists() or live_dir.is_symlink():
                    raise OSError(f"Live directory '{live_dir}' still blocks restoration.")
                os.replace(backup_dir, live_dir)
            if not (live_dir.exists() or live_dir.is_symlink()):
                errors.append(f"Restored split directory missing after rollback: '{live_dir}'")
        except BaseException as exc:
            errors.append(f"Failed to restore backed-up split '{split_name}': {exc}")

    # 5. Verify the ENTIRE backup workspace (including any untracked backup entries)
    try:
        remaining_backup_items = _list_remaining_backup_entries(backup_root)
    except BaseException as exc:
        errors.append(f"Unable to verify backup workspace '{backup_root}': {exc}")
        remaining_backup_items = []

    if remaining_backup_items:
        errors.append(
            "Unrestored backup item(s) still remain in recovery workspace: "
            + ", ".join(str(p) for p in remaining_backup_items[:10])
        )

    return len(errors) == 0, errors


def _cleanup_transaction_workspace(
    tx_dir: Path,
    tmp_parent: Path,
    created_tmp_parent: bool,
) -> str | None:
    """
    Remove a completed transaction directory cleanly without swallowing errors silently.
    Returns a warning message if cleanup fails, or None on full cleanup.
    """
    try:
        if tx_dir.exists():
            shutil.rmtree(tx_dir, ignore_errors=False)
        if created_tmp_parent and tmp_parent.is_dir():
            try:
                tmp_parent.rmdir()
            except OSError:
                pass
        return None
    except BaseException as exc:
        msg = (
            f"CLEANUP WARNING: Transaction succeeded/rolled back, but temporary "
            f"workspace cleanup failed at '{tx_dir}': {exc}. Live data was not modified."
        )
        print(msg, file=sys.stderr)
        return msg


def _stage_and_swap_splits(
    root: Path,
    split_assignments: dict[str, list[tuple[str, Path]]],
    class_summary: dict[str, dict[str, int]],
    summary_payload: dict,
) -> tuple[Path, Path, str | None]:
    """
    Execute splits and report generation as a single atomic transaction:
    1. Stage `train`, `val`, `test` and summary reports inside `<root>/tmp/split_tx_*`.
    2. Verify all staged images (counts, sizes, SHA-256) and reports before modifying live files.
    3. Back up previous splits and reports into `tx_dir/backup`.
    4. Swap staged splits and reports into live paths.
    5. On any failure (including KeyboardInterrupt), roll back splits + reports and preserve
       `tx_dir/backup` if recovery fails or is interrupted.
    """
    tmp_parent = root / "tmp"
    created_tmp_parent = not tmp_parent.exists()
    tmp_parent.mkdir(parents=True, exist_ok=True)
    tx_dir = Path(tempfile.mkdtemp(prefix="split_tx_", dir=str(tmp_parent)))
    staging_root = tx_dir / "staged"
    staging_reports = staging_root / "reports"
    backup_root = tx_dir / "backup"
    backup_reports_dir = backup_root / "reports"
    failed_root = tx_dir / "failed_install"
    live_reports_dir = root / "reports"

    swap_started = False
    transaction_committed = False
    rollback_succeeded = False
    cleaned_up = False

    try:
        # Phase 1: Stage images and reports completely before touching live files
        copied_records: list[tuple[str, str, Path, Path, int, str]] = []
        for split_name in SPLITS:
            for cls in CLASSES:
                (staging_root / split_name / cls).mkdir(parents=True, exist_ok=True)
            for cls, src_path in split_assignments[split_name]:
                src_size = src_path.stat().st_size
                src_sha256 = compute_sha256(src_path)
                dest_path = _copy_preserving_filename(
                    src_path, staging_root / split_name / cls
                )
                copied_records.append(
                    (split_name, cls, src_path, dest_path, src_size, src_sha256)
                )

        _verify_staged_outputs(staging_root, copied_records, class_summary)
        _stage_reports(staging_reports, summary_payload, class_summary)
        _verify_staged_reports(staging_reports, summary_payload, class_summary)

        # Phase 2: Atomic backup + swap of BOTH split directories and summary reports
        backup_root.mkdir(parents=True, exist_ok=True)
        backup_reports_dir.mkdir(parents=True, exist_ok=True)
        backed_up_splits: list[str] = []
        backed_up_reports: list[str] = []
        installed_splits: list[str] = []
        installed_reports: list[str] = []

        swap_started = True
        try:
            for split_name in SPLITS:
                live_dir = root / split_name
                if live_dir.exists() or live_dir.is_symlink():
                    os.replace(live_dir, backup_root / split_name)
                    backed_up_splits.append(split_name)

            for fname in REPORT_FILENAMES:
                live_report = live_reports_dir / fname
                if live_report.exists() or live_report.is_symlink():
                    os.replace(live_report, backup_reports_dir / fname)
                    backed_up_reports.append(fname)

            for split_name in SPLITS:
                os.replace(staging_root / split_name, root / split_name)
                installed_splits.append(split_name)

            live_reports_dir.mkdir(parents=True, exist_ok=True)
            for fname in REPORT_FILENAMES:
                os.replace(staging_reports / fname, live_reports_dir / fname)
                installed_reports.append(fname)

            transaction_committed = True
        except BaseException as swap_exc:
            ok, rollback_errors = _rollback_transaction(
                root=root,
                staging_root=staging_root,
                staging_reports=staging_reports,
                live_reports_dir=live_reports_dir,
                backup_root=backup_root,
                failed_root=failed_root,
                backed_up_splits=backed_up_splits,
                backed_up_reports=backed_up_reports,
                installed_splits=installed_splits,
                installed_reports=installed_reports,
            )
            rollback_succeeded = ok
            if not ok:
                recovery_msg = (
                    f"CRITICAL: Split transaction rollback did not complete cleanly. "
                    f"Recovery workspace preserved at '{tx_dir}' (backups in '{backup_root}'). "
                    f"Details: {'; '.join(rollback_errors)}"
                )
                print(recovery_msg, file=sys.stderr)
                raise SplitTransactionError(recovery_msg) from swap_exc
            raise

        cleanup_warning = _cleanup_transaction_workspace(
            tx_dir, tmp_parent, created_tmp_parent
        )
        cleaned_up = True
        return (
            live_reports_dir / "split_summary.json",
            live_reports_dir / "split_summary.csv",
            cleanup_warning,
        )
    finally:
        # Never clean tx_dir if any previous valid data remains in backup on a non-committed run
        if not cleaned_up:
            remaining_backups: list[Path] = []
            backup_check_failed = False
            if swap_started and not transaction_committed:
                try:
                    remaining_backups = _list_remaining_backup_entries(backup_root)
                except BaseException:
                    backup_check_failed = True

            safe_to_clean = (
                (not swap_started)
                or transaction_committed
                or (
                    rollback_succeeded
                    and not remaining_backups
                    and not backup_check_failed
                )
            )
            if safe_to_clean:
                _cleanup_transaction_workspace(
                    tx_dir, tmp_parent, created_tmp_parent
                )
            else:
                print(
                    f"RECOVERY WORKSPACE PRESERVED: Previous backups retained at '{backup_root}' "
                    f"(transaction directory: '{tx_dir}').",
                    file=sys.stderr,
                )


def run_dataset_split(
    dataset_root: str | Path | None = None,
    train_ratio: float = 0.70,
    val_ratio: float = 0.15,
    test_ratio: float = 0.15,
    seed: int = 42,
    manifest_path: str | Path | None = None,
    confirm_duplicates_reviewed: bool = False,
    confirm_overwrite: bool = False,
    dry_run: bool = False,
) -> dict:
    """
    Validate hygiene gates and create reproducible, duplicate-safe `train`/`val`/`test`
    copies via staged atomic swap. Never modifies or moves source files in `raw/`.
    """
    _validate_ratios(train_ratio, val_ratio, test_ratio)
    root = resolve_dataset_root(dataset_root)
    raw_dir = root / "raw"
    if not raw_dir.is_dir() and not raw_dir.is_symlink():
        raise FileNotFoundError(f"Raw dataset directory not found: {raw_dir}")

    try:
        assert_no_raw_symlinks(root, CLASSES)
        raw_files = iter_raw_files(root, CLASSES)
    except UnsafeSymlinkError as exc:
        raise SplitGuardError(str(exc)) from exc

    if not raw_files:
        raise SplitGuardError(f"No files found inside '{raw_dir}'. Nothing to split.")

    # Gate 1: Reject unreadable, unsupported, format-mismatched, or non-standard formats
    invalid_files: list[tuple[str, str]] = []
    valid_items: list[tuple[str, Path, str]] = []
    rel_to_index: dict[str, int] = {}
    rel_to_class: dict[str, str] = {}

    for class_name, file_path in raw_files:
        inspection = inspect_image_file(class_name, file_path, root)
        if not inspection.is_readable:
            invalid_files.append((inspection.relative_path, inspection.error_reason))
            continue
        if inspection.format_category != "standard":
            invalid_files.append(
                (
                    inspection.relative_path,
                    f"Non-standard image format '{inspection.extension}'; convert to .jpg/.png/.webp before splitting",
                )
            )
            continue
        if inspection.format_mismatch:
            invalid_files.append(
                (
                    inspection.relative_path,
                    f"Extension '{inspection.extension}' mismatches actual format '{inspection.pil_format}'",
                )
            )
            continue

        idx = len(valid_items)
        valid_items.append((class_name, file_path, inspection.relative_path))
        rel_to_index[inspection.relative_path] = idx
        rel_to_class[inspection.relative_path] = class_name

    if invalid_files:
        preview = ", ".join(f"{p} ({r})" for p, r in invalid_files[:5])
        raise SplitGuardError(
            f"Found {len(invalid_files)} invalid or non-standard file(s) in raw/: {preview}. "
            "Run dataset_audit.py and clean/convert them before splitting."
        )

    # Gate 2: Require up-to-date, strictly valid, reviewed deduplication manifest
    resolved_manifest = (
        Path(manifest_path).resolve()
        if manifest_path
        else root / "reports" / "duplicate_groups.json"
    )
    manifest = _load_and_verify_dedup_manifest(
        root, resolved_manifest, confirm_duplicates_reviewed, rel_to_class
    )

    # Gate 3: Inspect ALL train/val/test contents even on --dry-run
    existing_scan = _inspect_existing_split_outputs(
        root, confirm_overwrite=confirm_overwrite
    )

    # Group duplicate clusters via Union-Find so no duplicate group spans splits
    uf = UnionFind(len(valid_items))
    for group in manifest["groups"]:
        member_indices = [
            rel_to_index[member["relative_path"]] for member in group["members"]
        ]
        anchor_idx = member_indices[0]
        for other_idx in member_indices[1:]:
            uf.union(anchor_idx, other_idx)

    grouped: dict[int, list[tuple[str, Path]]] = {}
    for idx, (cls, path, _) in enumerate(valid_items):
        grouped.setdefault(uf.find(idx), []).append((cls, path))
    clusters = list(grouped.values())

    ratios = {"train": train_ratio, "val": val_ratio, "test": test_ratio}
    split_assignments = _assign_clusters_to_splits(clusters, ratios, seed)

    class_summary: dict[str, dict[str, int]] = {}
    for cls in CLASSES:
        raw_count = sum(1 for item_cls, _, _ in valid_items if item_cls == cls)
        train_count = sum(1 for item_cls, _ in split_assignments["train"] if item_cls == cls)
        val_count = sum(1 for item_cls, _ in split_assignments["val"] if item_cls == cls)
        test_count = sum(1 for item_cls, _ in split_assignments["test"] if item_cls == cls)
        class_summary[cls] = {
            "raw": raw_count,
            "train": train_count,
            "val": val_count,
            "test": test_count,
            "total_split": train_count + val_count + test_count,
        }

    summary_payload = {
        "dataset_root": str(root),
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "dry_run": dry_run,
        "seed": seed,
        "ratios": ratios,
        "duplicate_groups_preserved": len(manifest["groups"]),
        "total_images": len(valid_items),
        "existing_files_replaced": len(existing_scan["existing_files"]),
        "unexpected_dirs_replaced": len(existing_scan["unexpected_dirs"]),
        "class_summary": class_summary,
    }

    if not dry_run:
        summary_json, summary_csv, cleanup_warning = _stage_and_swap_splits(
            root, split_assignments, class_summary, summary_payload
        )
        summary_payload["summary_json"] = str(summary_json)
        summary_payload["summary_csv"] = str(summary_csv)
        if cleanup_warning:
            summary_payload["cleanup_warning"] = cleanup_warning

    summary_payload["split_assignments"] = {
        split_name: [
            {"class_name": cls, "relative_path": path.relative_to(root).as_posix()}
            for cls, path in items
        ]
        for split_name, items in split_assignments.items()
    }
    return summary_payload


def print_split_summary(summary: dict) -> None:
    """Display per-class split counts."""
    mode = "DRY RUN" if summary["dry_run"] else "COPIED"
    print(f"=== UrbanResolve AI — Reproducible Dataset Split ({mode}) ===")
    print(f"Dataset root               : {summary['dataset_root']}")
    print(f"Random seed                : {summary['seed']}")
    print(
        f"Target ratios              : train={summary['ratios']['train']:.0%}, "
        f"val={summary['ratios']['val']:.0%}, test={summary['ratios']['test']:.0%}"
    )
    print(f"Duplicate groups kept intact: {summary['duplicate_groups_preserved']}")
    if summary.get("existing_files_replaced") or summary.get("unexpected_dirs_replaced"):
        action = "Would replace" if summary["dry_run"] else "Replaced"
        print(
            f"{action:<27}: {summary['existing_files_replaced']} file(s), "
            f"{summary['unexpected_dirs_replaced']} unexpected folder(s)"
        )
    print("")
    header = f"{'Class':<13} {'Raw':>6} {'Train':>6} {'Val':>6} {'Test':>6} {'SplitSum':>9}"
    print(header)
    print("-" * len(header))
    for cls in CLASSES:
        row = summary["class_summary"][cls]
        print(
            f"{cls:<13} {row['raw']:>6} {row['train']:>6} "
            f"{row['val']:>6} {row['test']:>6} {row['total_split']:>9}"
        )
    if not summary["dry_run"]:
        print(f"\nSplit summary CSV  : {summary['summary_csv']}")
        print(f"Split summary JSON : {summary['summary_json']}")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Split deduplicated raw dataset into 70:15:15 train/val/test copies."
    )
    parser.add_argument(
        "--dataset-root",
        default=None,
        help="Path to dataset root (default: ai-service/datasets/civic_issues).",
    )
    parser.add_argument("--train-ratio", type=float, default=0.70)
    parser.add_argument("--val-ratio", type=float, default=0.15)
    parser.add_argument("--test-ratio", type=float, default=0.15)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument(
        "--manifest-path",
        default=None,
        help="Path to duplicate_groups.json (default: <dataset-root>/reports/duplicate_groups.json).",
    )
    parser.add_argument(
        "--confirm-duplicates-reviewed",
        action="store_true",
        help="Confirm that all duplicate groups in duplicate_groups.json were manually reviewed.",
    )
    parser.add_argument(
        "--confirm-overwrite",
        action="store_true",
        help="Allow replacing non-empty train/val/test directories.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate safety gates and print planned split counts without copying files.",
    )
    return parser


def main() -> int:
    args = build_parser().parse_args()
    try:
        summary = run_dataset_split(
            dataset_root=args.dataset_root,
            train_ratio=args.train_ratio,
            val_ratio=args.val_ratio,
            test_ratio=args.test_ratio,
            seed=args.seed,
            manifest_path=args.manifest_path,
            confirm_duplicates_reviewed=args.confirm_duplicates_reviewed,
            confirm_overwrite=args.confirm_overwrite,
            dry_run=args.dry_run,
        )
    except (SplitGuardError, ValueError, FileNotFoundError) as exc:
        print(f"SPLIT BLOCKED: {exc}")
        return 1

    print_split_summary(summary)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
