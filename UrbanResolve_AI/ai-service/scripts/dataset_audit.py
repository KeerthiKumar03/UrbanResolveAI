"""
Non-destructive raw image audit utility for UrbanResolve AI.

Scans `ai-service/datasets/civic_issues/raw/<class>/`, checks format support,
validates Pillow & OpenCV readability, summarizes dimensions, flags unusually
small images, computes OpenCV Laplacian blur variance, and exports a CSV report
for manual review without modifying or deleting any source file.
"""

from __future__ import annotations

import argparse
import csv
import statistics
from dataclasses import asdict, dataclass
from pathlib import Path

from dataset_utils import (
    CLASSES,
    ImageInspectionResult,
    iter_raw_files,
    resolve_dataset_root,
    inspect_image_file,
)


@dataclass(frozen=True)
class AuditThresholds:
    min_width: int = 128
    min_height: int = 128
    blur_threshold: float = 100.0


@dataclass(frozen=True)
class AuditFinding:
    class_name: str
    relative_path: str
    file_path: str
    extension: str
    format_category: str
    pil_format: str
    is_readable: bool
    width: int | None
    height: int | None
    size_bytes: int
    blur_score: float | None
    flags: str
    error_reason: str


def evaluate_flags(result: ImageInspectionResult, thresholds: AuditThresholds) -> list[str]:
    """Derive manual-review warning flags for a single inspected image."""
    flags: list[str] = []
    if result.format_category == "unsupported":
        flags.append("UNSUPPORTED_FORMAT")
        return flags

    if not result.is_readable:
        flags.append("CORRUPTED_OR_UNREADABLE")
        return flags

    if result.format_category == "unusual":
        flags.append("UNUSUAL_IMAGE_FORMAT")
    if result.format_mismatch:
        flags.append("FORMAT_EXTENSION_MISMATCH")

    if (
        result.width is not None
        and result.height is not None
        and (result.width < thresholds.min_width or result.height < thresholds.min_height)
    ):
        flags.append("TOO_SMALL")

    if result.blur_score is not None and result.blur_score < thresholds.blur_threshold:
        flags.append("POTENTIALLY_BLURRY")

    return flags


def run_dataset_audit(
    dataset_root: str | Path | None = None,
    thresholds: AuditThresholds | None = None,
    output_csv: str | Path | None = None,
) -> dict:
    """
    Execute a full read-only audit across `<dataset_root>/raw/<class>/`.
    Returns structured summary counts, per-class dimension metrics, and flagged records.
    """
    root = resolve_dataset_root(dataset_root)
    cfg = thresholds or AuditThresholds()
    raw_dir = root / "raw"

    if not raw_dir.is_dir():
        raise FileNotFoundError(f"Raw dataset directory not found: {raw_dir}")

    files = iter_raw_files(root, CLASSES)
    per_class: dict[str, dict] = {}
    for cls in CLASSES:
        per_class[cls] = {
            "total_files": 0,
            "readable_images": 0,
            "corrupted_images": 0,
            "unsupported_files": 0,
            "unusual_format_images": 0,
            "small_images": 0,
            "blurry_images": 0,
            "widths": [],
            "heights": [],
            "blur_scores": [],
        }

    findings: list[AuditFinding] = []
    suspicious_findings: list[AuditFinding] = []

    for class_name, file_path in files:
        stats = per_class[class_name]
        stats["total_files"] += 1
        result = inspect_image_file(class_name, file_path, root)
        flags = evaluate_flags(result, cfg)

        if result.format_category == "unsupported":
            stats["unsupported_files"] += 1
        elif not result.is_readable:
            stats["corrupted_images"] += 1
        else:
            stats["readable_images"] += 1
            if result.width is not None and result.height is not None:
                stats["widths"].append(result.width)
                stats["heights"].append(result.height)
            if result.blur_score is not None:
                stats["blur_scores"].append(result.blur_score)
            if "UNUSUAL_IMAGE_FORMAT" in flags or "FORMAT_EXTENSION_MISMATCH" in flags:
                stats["unusual_format_images"] += 1
            if "TOO_SMALL" in flags:
                stats["small_images"] += 1
            if "POTENTIALLY_BLURRY" in flags:
                stats["blurry_images"] += 1

        finding = AuditFinding(
            class_name=result.class_name,
            relative_path=result.relative_path,
            file_path=str(result.file_path),
            extension=result.extension,
            format_category=result.format_category,
            pil_format=result.pil_format,
            is_readable=result.is_readable,
            width=result.width,
            height=result.height,
            size_bytes=result.size_bytes,
            blur_score=result.blur_score,
            flags=";".join(flags) if flags else "OK",
            error_reason=result.error_reason,
        )
        findings.append(finding)
        if flags:
            suspicious_findings.append(finding)

    # Summarize dimension ranges without carrying huge raw lists
    class_summaries: dict[str, dict] = {}
    for cls, stats in per_class.items():
        widths = stats["widths"]
        heights = stats["heights"]
        blurs = stats["blur_scores"]
        class_summaries[cls] = {
            "total_files": stats["total_files"],
            "readable_images": stats["readable_images"],
            "corrupted_images": stats["corrupted_images"],
            "unsupported_files": stats["unsupported_files"],
            "unusual_format_images": stats["unusual_format_images"],
            "small_images": stats["small_images"],
            "blurry_images": stats["blurry_images"],
            "min_dimensions": (min(widths), min(heights)) if widths else None,
            "median_dimensions": (
                int(statistics.median(widths)),
                int(statistics.median(heights)),
            )
            if widths
            else None,
            "max_dimensions": (max(widths), max(heights)) if widths else None,
            "median_blur_variance": round(statistics.median(blurs), 2) if blurs else None,
        }

    csv_path = (
        Path(output_csv).resolve()
        if output_csv
        else root / "reports" / "dataset_audit_report.csv"
    )
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = list(AuditFinding.__dataclass_fields__.keys())
    with csv_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for row in findings:
            writer.writerow(asdict(row))

    return {
        "dataset_root": str(root),
        "raw_dir": str(raw_dir),
        "thresholds": asdict(cfg),
        "total_files": len(findings),
        "total_readable": sum(s["readable_images"] for s in class_summaries.values()),
        "total_suspicious": len(suspicious_findings),
        "class_summaries": class_summaries,
        "suspicious_findings": suspicious_findings,
        "report_csv": str(csv_path),
    }


def _format_dims(dims: tuple[int, int] | None) -> str:
    if not dims:
        return "-"
    return f"{dims[0]}x{dims[1]}"


def print_audit_summary(summary: dict) -> None:
    """Render human-readable audit findings for manual review."""
    print("=== UrbanResolve AI — Non-Destructive Raw Dataset Audit ===")
    print(f"Dataset root : {summary['dataset_root']}")
    print(
        f"Thresholds   : min={summary['thresholds']['min_width']}x"
        f"{summary['thresholds']['min_height']} px, "
        f"blur_variance>={summary['thresholds']['blur_threshold']}"
    )
    print(
        f"Totals       : files={summary['total_files']}, "
        f"readable={summary['total_readable']}, "
        f"flagged_for_review={summary['total_suspicious']}"
    )
    print("")
    header = (
        f"{'Class':<13} {'Files':>5} {'Valid':>5} {'Corrupt':>7} {'Unsup':>5} "
        f"{'Unusual':>7} {'Small':>5} {'Blurry':>6} {'MinDim':>10} {'MedDim':>10} {'MaxDim':>10}"
    )
    print(header)
    print("-" * len(header))
    for cls in CLASSES:
        s = summary["class_summaries"][cls]
        print(
            f"{cls:<13} {s['total_files']:>5} {s['readable_images']:>5} "
            f"{s['corrupted_images']:>7} {s['unsupported_files']:>5} "
            f"{s['unusual_format_images']:>7} {s['small_images']:>5} "
            f"{s['blurry_images']:>6} {_format_dims(s['min_dimensions']):>10} "
            f"{_format_dims(s['median_dimensions']):>10} {_format_dims(s['max_dimensions']):>10}"
        )

    suspicious: list[AuditFinding] = summary["suspicious_findings"]
    if suspicious:
        print("\nFlagged items for manual review (no files modified or deleted):")
        for item in suspicious[:50]:
            dim_txt = (
                f"{item.width}x{item.height}"
                if item.width and item.height
                else "n/a"
            )
            blur_txt = f"{item.blur_score:.2f}" if item.blur_score is not None else "n/a"
            detail = f" ({item.error_reason})" if item.error_reason else ""
            print(
                f"  - [{item.flags}] {item.relative_path} | "
                f"dim={dim_txt} | blur={blur_txt}{detail}"
            )
        if len(suspicious) > 50:
            print(f"  ... ({len(suspicious) - 50} more rows; see CSV report)")
    else:
        print("\nNo suspicious, corrupted, small, blurry, or unsupported files detected.")

    print(f"\nCSV report written to: {summary['report_csv']}")


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Audit raw UrbanResolve AI classification images without modifying files."
    )
    parser.add_argument(
        "--dataset-root",
        default=None,
        help="Path to dataset root (default: ai-service/datasets/civic_issues).",
    )
    parser.add_argument(
        "--min-width",
        type=int,
        default=128,
        help="Flag images narrower than this pixel width (default: 128).",
    )
    parser.add_argument(
        "--min-height",
        type=int,
        default=128,
        help="Flag images shorter than this pixel height (default: 128).",
    )
    parser.add_argument(
        "--blur-threshold",
        type=float,
        default=100.0,
        help="Flag images whose Laplacian variance is below this threshold (default: 100.0).",
    )
    parser.add_argument(
        "--output-csv",
        default=None,
        help="Optional output CSV report path (default: <dataset-root>/reports/dataset_audit_report.csv).",
    )
    return parser


def main() -> int:
    args = build_parser().parse_args()
    thresholds = AuditThresholds(
        min_width=args.min_width,
        min_height=args.min_height,
        blur_threshold=args.blur_threshold,
    )
    summary = run_dataset_audit(
        dataset_root=args.dataset_root,
        thresholds=thresholds,
        output_csv=args.output_csv,
    )
    print_audit_summary(summary)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
