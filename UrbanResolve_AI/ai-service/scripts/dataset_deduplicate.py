"""
Non-destructive perceptual duplicate detection utility for UrbanResolve AI.

Computes SHA-256 byte digests and 64-bit difference hashes (dHash) across raw
class directories, clusters exact and near-duplicate images via transitive
Hamming distance, and exports a CSV report plus review manifest without ever
modifying or deleting any images.
"""

from __future__ import annotations

import argparse
import csv
import json
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path

from dataset_utils import (
    CLASSES,
    UnionFind,
    compute_dhash,
    compute_raw_inventory_fingerprint,
    compute_sha256,
    hamming_distance,
    inspect_image_file,
    iter_raw_files,
    resolve_dataset_root,
)


@dataclass(frozen=True)
class HashedImageRecord:
    index: int
    class_name: str
    file_path: Path
    relative_path: str
    width: int
    height: int
    size_bytes: int
    sha256: str
    dhash: int
    dhash_hex: str


def _collect_hashed_images(
    root: Path,
) -> tuple[list[HashedImageRecord], list[tuple[str, str]]]:
    """Hash all readable raw images and record any skipped unreadable files."""
    records: list[HashedImageRecord] = []
    skipped: list[tuple[str, str]] = []

    for class_name, file_path in iter_raw_files(root, CLASSES):
        inspection = inspect_image_file(class_name, file_path, root)
        if not inspection.is_readable or inspection.width is None or inspection.height is None:
            skipped.append((inspection.relative_path, inspection.error_reason or "Unreadable"))
            continue

        dhash = compute_dhash(file_path)
        if dhash is None:
            skipped.append((inspection.relative_path, "Failed to compute dHash"))
            continue

        sha = compute_sha256(file_path)
        records.append(
            HashedImageRecord(
                index=len(records),
                class_name=class_name,
                file_path=file_path,
                relative_path=inspection.relative_path,
                width=inspection.width,
                height=inspection.height,
                size_bytes=inspection.size_bytes,
                sha256=sha,
                dhash=dhash,
                dhash_hex=f"{dhash:016x}",
            )
        )

    return records, skipped


def run_duplicate_detection(
    dataset_root: str | Path | None = None,
    threshold: int = 5,
    scope: str = "all-classes",
    output_csv: str | Path | None = None,
    output_manifest: str | Path | None = None,
) -> dict:
    """
    Identify exact and near-duplicate raw images using SHA-256 + 64-bit dHash.
    Exports CSV & JSON reports under `<dataset-root>/reports/` without modifying files.
    """
    if threshold < 0 or threshold > 64:
        raise ValueError("threshold must be between 0 and 64 Hamming bits.")
    if scope not in ("all-classes", "within-class"):
        raise ValueError("scope must be 'all-classes' or 'within-class'.")

    root = resolve_dataset_root(dataset_root)
    raw_dir = root / "raw"
    if not raw_dir.is_dir():
        raise FileNotFoundError(f"Raw dataset directory not found: {raw_dir}")

    records, skipped = _collect_hashed_images(root)
    uf = UnionFind(len(records))
    edge_distances: dict[tuple[int, int], tuple[str, int]] = {}

    for i in range(len(records)):
        rec_i = records[i]
        for j in range(i + 1, len(records)):
            rec_j = records[j]
            if scope == "within-class" and rec_i.class_name != rec_j.class_name:
                continue

            if rec_i.sha256 == rec_j.sha256:
                uf.union(i, j)
                edge_distances[(i, j)] = ("EXACT_FILE_SHA256", 0)
                continue

            dist = hamming_distance(rec_i.dhash, rec_j.dhash)
            if dist <= threshold:
                uf.union(i, j)
                match_kind = "EXACT_DHASH" if dist == 0 else "NEAR_DHASH"
                edge_distances[(i, j)] = (match_kind, dist)

    clusters_by_root: dict[int, list[HashedImageRecord]] = {}
    for rec in records:
        cluster_id = uf.find(rec.index)
        clusters_by_root.setdefault(cluster_id, []).append(rec)

    duplicate_clusters = [
        members for members in clusters_by_root.values() if len(members) > 1
    ]
    duplicate_clusters.sort(key=lambda grp: min(m.relative_path for m in grp))

    csv_rows: list[dict] = []
    manifest_groups: list[dict] = []

    for group_idx, members in enumerate(duplicate_clusters, start=1):
        group_id = f"DUP-{group_idx:04d}"
        # Prefer largest pixel area, then larger byte size, then deterministic relative_path
        ranked = sorted(
            members,
            key=lambda m: (-(m.width * m.height), -m.size_bytes, m.relative_path),
        )
        anchor = ranked[0]

        member_indices = {m.index for m in members}
        group_edges = [
            info
            for (a, b), info in edge_distances.items()
            if a in member_indices and b in member_indices
        ]

        group_member_entries = []
        for pos, member in enumerate(ranked):
            if pos == 0:
                dist_to_anchor = 0
                match_type = "GROUP_ANCHOR"
                suggested_action = "KEEP_CANDIDATE"
            else:
                if member.sha256 == anchor.sha256:
                    dist_to_anchor = 0
                    match_type = "EXACT_FILE_SHA256"
                else:
                    dist_to_anchor = hamming_distance(anchor.dhash, member.dhash)
                    match_type = "EXACT_DHASH" if dist_to_anchor == 0 else "NEAR_DHASH"
                suggested_action = "REVIEW_OR_REMOVE"

            similarity_pct = round((1.0 - (dist_to_anchor / 64.0)) * 100.0, 2)
            row = {
                "group_id": group_id,
                "group_size": len(ranked),
                "class_name": member.class_name,
                "relative_path": member.relative_path,
                "file_path": str(member.file_path),
                "match_type": match_type,
                "hamming_distance_to_anchor": dist_to_anchor,
                "similarity_pct": similarity_pct,
                "width": member.width,
                "height": member.height,
                "size_bytes": member.size_bytes,
                "dhash_hex": member.dhash_hex,
                "sha256": member.sha256,
                "suggested_action": suggested_action,
                "review_status": "PENDING",
            }
            csv_rows.append(row)
            group_member_entries.append(
                {
                    "class_name": member.class_name,
                    "relative_path": member.relative_path,
                    "match_type": match_type,
                    "hamming_distance_to_anchor": dist_to_anchor,
                    "similarity_pct": similarity_pct,
                    "width": member.width,
                    "height": member.height,
                    "suggested_action": suggested_action,
                }
            )

        manifest_groups.append(
            {
                "group_id": group_id,
                "group_size": len(ranked),
                "cross_class": len({m.class_name for m in ranked}) > 1,
                "edge_match_types": sorted({kind for kind, _ in group_edges}),
                "members": group_member_entries,
            }
        )

    csv_path = (
        Path(output_csv).resolve()
        if output_csv
        else root / "reports" / "duplicate_report.csv"
    )
    manifest_path = (
        Path(output_manifest).resolve()
        if output_manifest
        else root / "reports" / "duplicate_groups.json"
    )
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    manifest_path.parent.mkdir(parents=True, exist_ok=True)

    fieldnames = [
        "group_id",
        "group_size",
        "class_name",
        "relative_path",
        "file_path",
        "match_type",
        "hamming_distance_to_anchor",
        "similarity_pct",
        "width",
        "height",
        "size_bytes",
        "dhash_hex",
        "sha256",
        "suggested_action",
        "review_status",
    ]
    with csv_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for row in csv_rows:
            writer.writerow(row)

    manifest_payload = {
        "dataset_root": str(root),
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "hash_algorithm": "dHash-64bit + SHA-256",
        "scope": scope,
        "hamming_threshold": threshold,
        "raw_inventory_fingerprint": compute_raw_inventory_fingerprint(root, CLASSES),
        "total_images_hashed": len(records),
        "skipped_unreadable_count": len(skipped),
        "duplicate_group_count": len(manifest_groups),
        "duplicate_image_count": sum(g["group_size"] for g in manifest_groups),
        "reviewed": len(manifest_groups) == 0,
        "review_instructions": (
            "No duplicates found."
            if len(manifest_groups) == 0
            else "Inspect duplicate_report.csv manually, remove unwanted files and re-run deduplication, "
            "or set 'reviewed': true after confirming intentional groups should stay in the same split."
        ),
        "groups": manifest_groups,
    }
    manifest_path.write_text(
        json.dumps(manifest_payload, indent=2), encoding="utf-8"
    )

    return {
        "dataset_root": str(root),
        "total_images_hashed": len(records),
        "skipped_unreadable": skipped,
        "duplicate_group_count": len(manifest_groups),
        "duplicate_image_count": manifest_payload["duplicate_image_count"],
        "reviewed": manifest_payload["reviewed"],
        "groups": manifest_groups,
        "report_csv": str(csv_path),
        "manifest_json": str(manifest_path),
    }


def print_dedup_summary(summary: dict) -> None:
    """Display readable duplicate analysis summary."""
    print("=== UrbanResolve AI — Non-Destructive Duplicate Detection (dHash) ===")
    print(f"Dataset root          : {summary['dataset_root']}")
    print(f"Valid images hashed   : {summary['total_images_hashed']}")
    print(f"Skipped unreadable    : {len(summary['skipped_unreadable'])}")
    print(f"Duplicate groups      : {summary['duplicate_group_count']}")
    print(f"Images in dup groups  : {summary['duplicate_image_count']}")
    if summary["duplicate_group_count"] > 0:
        print("\nSuspected duplicate groups (no files were deleted):")
        for grp in summary["groups"][:25]:
            cross = " [CROSS-CLASS]" if grp["cross_class"] else ""
            print(f"  {grp['group_id']} ({grp['group_size']} files){cross}:")
            for m in grp["members"]:
                print(
                    f"    - {m['relative_path']} | {m['match_type']} | "
                    f"dist={m['hamming_distance_to_anchor']} ({m['similarity_pct']}%) | "
                    f"{m['width']}x{m['height']} | {m['suggested_action']}"
                )
        if summary["duplicate_group_count"] > 25:
            print(f"  ... ({summary['duplicate_group_count'] - 25} more groups in CSV)")
    else:
        print("\nNo exact or near-duplicate images found at current threshold.")

    print(f"\nCSV report written to : {summary['report_csv']}")
    print(f"Review manifest JSON  : {summary['manifest_json']}")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Detect exact and near-duplicate images in raw dataset without deleting files."
    )
    parser.add_argument(
        "--dataset-root",
        default=None,
        help="Path to dataset root (default: ai-service/datasets/civic_issues).",
    )
    parser.add_argument(
        "--threshold",
        type=int,
        default=5,
        help="Maximum 64-bit dHash Hamming distance to treat as near-duplicate (default: 5).",
    )
    parser.add_argument(
        "--scope",
        choices=("all-classes", "within-class"),
        default="all-classes",
        help="Compare images across all classes or only within each class folder (default: all-classes).",
    )
    parser.add_argument(
        "--output-csv",
        default=None,
        help="Optional CSV output path (default: <dataset-root>/reports/duplicate_report.csv).",
    )
    parser.add_argument(
        "--output-manifest",
        default=None,
        help="Optional group review JSON path (default: <dataset-root>/reports/duplicate_groups.json).",
    )
    return parser


def main() -> int:
    args = build_parser().parse_args()
    summary = run_duplicate_detection(
        dataset_root=args.dataset_root,
        threshold=args.threshold,
        scope=args.scope,
        output_csv=args.output_csv,
        output_manifest=args.output_manifest,
    )
    print_dedup_summary(summary)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
