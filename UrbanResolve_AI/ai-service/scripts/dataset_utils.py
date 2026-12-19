"""
Shared dataset curation utilities for UrbanResolve AI's 7-class image
classification dataset (`pothole`, `garbage`, `water_leak`, `drainage`,
`streetlight`, `tree_hazard`, `non_civic`).

All helpers here are strictly non-destructive: they never delete, overwrite,
resize, or modify source image files.
"""

from __future__ import annotations

import hashlib
import os
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

import cv2
import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

CLASSES: tuple[str, ...] = (
    "pothole",
    "garbage",
    "water_leak",
    "drainage",
    "streetlight",
    "tree_hazard",
    "non_civic",
)

STANDARD_IMAGE_EXTENSIONS: frozenset[str] = frozenset(
    {".jpg", ".jpeg", ".png", ".webp"}
)
UNUSUAL_IMAGE_EXTENSIONS: frozenset[str] = frozenset(
    {".jfif", ".bmp", ".tif", ".tiff", ".gif", ".ico"}
)

EXTENSION_TO_EXPECTED_PIL_FORMATS: dict[str, frozenset[str]] = {
    ".jpg": frozenset({"JPEG"}),
    ".jpeg": frozenset({"JPEG"}),
    ".jfif": frozenset({"JPEG"}),
    ".png": frozenset({"PNG"}),
    ".webp": frozenset({"WEBP"}),
    ".bmp": frozenset({"BMP"}),
    ".tif": frozenset({"TIFF"}),
    ".tiff": frozenset({"TIFF"}),
    ".gif": frozenset({"GIF"}),
    ".ico": frozenset({"ICO"}),
}

AI_SERVICE_ROOT: Path = Path(__file__).resolve().parent.parent
DEFAULT_DATASET_ROOT: Path = AI_SERVICE_ROOT / "datasets" / "civic_issues"


@dataclass(frozen=True)
class ImageInspectionResult:
    """Structured metadata and quality summary for a single scanned file."""

    class_name: str
    file_path: Path
    relative_path: str
    extension: str
    format_category: str  # "standard" | "unusual" | "unsupported"
    pil_format: str
    format_mismatch: bool
    is_readable: bool
    error_reason: str
    width: int | None
    height: int | None
    size_bytes: int
    blur_score: float | None


def resolve_dataset_root(dataset_root: str | Path | None = None) -> Path:
    """Resolve and return the dataset root directory."""
    if dataset_root is None:
        return DEFAULT_DATASET_ROOT
    return Path(dataset_root).resolve()


def classify_extension(file_path: Path) -> str:
    """Categorize a file extension into standard, unusual, or unsupported."""
    ext = file_path.suffix.lower()
    if ext in STANDARD_IMAGE_EXTENSIONS:
        return "standard"
    if ext in UNUSUAL_IMAGE_EXTENSIONS:
        return "unusual"
    return "unsupported"


class UnsafeSymlinkError(ValueError):
    """Raised when a symlink or junction is detected inside raw dataset directories."""


def _is_symlink_or_junction(path: Path) -> bool:
    """
    Detect filesystem symlinks and Windows NTFS junctions without resolving targets.
    Fails closed by raising UnsafeSymlinkError if link/junction inspection raises OSError.
    """
    try:
        if path.is_symlink():
            return True
    except OSError as exc:
        raise UnsafeSymlinkError(
            f"Unable to verify symlink safety for '{path}': {exc}"
        ) from exc

    is_junction = getattr(path, "is_junction", None)
    if callable(is_junction):
        try:
            return bool(is_junction())
        except OSError as exc:
            raise UnsafeSymlinkError(
                f"Unable to verify Windows junction safety for '{path}': {exc}"
            ) from exc
    return False


def _resolve_outside_root(path: Path, dataset_root: Path) -> tuple[Path | None, bool]:
    """Return `(resolved_target, points_outside_root)` for a symlink/junction path."""
    root_resolved = dataset_root.resolve()
    try:
        target = path.resolve(strict=False)
    except OSError:
        return None, True
    return target, not target.is_relative_to(root_resolved)


def find_raw_symlinks(
    dataset_root: Path,
    classes: Iterable[str] = CLASSES,
) -> list[dict]:
    """
    Scan `<dataset_root>/raw` without following directory symlinks and return metadata
    for any symlinks or junctions encountered.
    """
    root = dataset_root.resolve()
    raw_dir = root / "raw"
    findings: list[dict] = []

    def record_if_link(candidate: Path) -> bool:
        if not _is_symlink_or_junction(candidate):
            return False
        target, outside = _resolve_outside_root(candidate, root)
        findings.append(
            {
                "path": candidate,
                "target": target,
                "points_outside_root": outside,
            }
        )
        return True

    if record_if_link(raw_dir) or not raw_dir.is_dir():
        return findings

    for class_name in classes:
        class_dir = raw_dir / class_name
        if not class_dir.exists() and not _is_symlink_or_junction(class_dir):
            continue
        if record_if_link(class_dir) or not class_dir.is_dir():
            continue

        for current_root, dirnames, filenames in os.walk(
            class_dir, topdown=True, followlinks=False
        ):
            cur_path = Path(current_root)
            safe_dirnames: list[str] = []
            for dname in sorted(dirnames):
                dpath = cur_path / dname
                if record_if_link(dpath):
                    # Never descend into symlinked or external directories
                    continue
                safe_dirnames.append(dname)
            dirnames[:] = safe_dirnames

            for fname in sorted(filenames):
                record_if_link(cur_path / fname)

    return findings


def assert_no_raw_symlinks(
    dataset_root: Path,
    classes: Iterable[str] = CLASSES,
) -> None:
    """Reject any symlinks or external junctions inside raw class directories."""
    symlinks = find_raw_symlinks(dataset_root, classes)
    if not symlinks:
        return
    external = [item for item in symlinks if item["points_outside_root"]]
    if external:
        sample = external[0]
        raise UnsafeSymlinkError(
            f"Rejected symlink resolving outside dataset root: '{sample['path']}' "
            f"-> '{sample['target']}' (total symlinks found: {len(symlinks)})."
        )
    sample = symlinks[0]
    raise UnsafeSymlinkError(
        f"Rejected symlink inside raw dataset directory: '{sample['path']}' "
        f"(total symlinks found: {len(symlinks)})."
    )


def iter_raw_files(
    dataset_root: Path,
    classes: Iterable[str] = CLASSES,
) -> list[tuple[str, Path]]:
    """
    Collect all regular files under `<dataset_root>/raw/<class_name>` sorted
    deterministically. Rejects any symlinks/junctions and never follows directory links.
    """
    assert_no_raw_symlinks(dataset_root, classes)
    raw_dir = dataset_root / "raw"
    discovered: list[tuple[str, Path]] = []
    for class_name in classes:
        class_dir = raw_dir / class_name
        if not class_dir.is_dir():
            continue
        class_files: list[Path] = []
        for current_root, dirnames, filenames in os.walk(
            class_dir, topdown=True, followlinks=False
        ):
            dirnames[:] = sorted(
                d for d in dirnames if not _is_symlink_or_junction(Path(current_root) / d)
            )
            cur_path = Path(current_root)
            for fname in filenames:
                fpath = cur_path / fname
                if not _is_symlink_or_junction(fpath) and fpath.is_file():
                    class_files.append(fpath)
        class_files.sort(key=lambda p: str(p).lower())
        for file_path in class_files:
            discovered.append((class_name, file_path))
    return discovered


def read_cv2_image(file_path: Path, flags: int = cv2.IMREAD_COLOR) -> np.ndarray | None:
    """Decode an image safely via OpenCV without failing on Windows Unicode paths."""
    try:
        raw_bytes = file_path.read_bytes()
    except OSError:
        return None
    if not raw_bytes:
        return None
    arr = np.frombuffer(raw_bytes, dtype=np.uint8)
    if arr.size == 0:
        return None
    return cv2.imdecode(arr, flags)


def compute_laplacian_blur_variance(gray_or_bgr: np.ndarray) -> float:
    """Compute Laplacian variance as a sharpness/blur metric using OpenCV."""
    if gray_or_bgr.ndim == 3:
        gray = cv2.cvtColor(gray_or_bgr, cv2.COLOR_BGR2GRAY)
    else:
        gray = gray_or_bgr
    return float(cv2.Laplacian(gray, cv2.CV_64F).var())


def inspect_image_file(
    class_name: str,
    file_path: Path,
    dataset_root: Path,
) -> ImageInspectionResult:
    """
    Validate file format, Pillow/OpenCV decode readability, EXIF-aware dimensions,
    and OpenCV Laplacian blur variance without mutating the source image.
    """
    ext = file_path.suffix.lower()
    format_category = classify_extension(file_path)
    try:
        rel_path = file_path.relative_to(dataset_root).as_posix()
    except ValueError:
        rel_path = str(file_path)

    try:
        size_bytes = file_path.stat().st_size
    except OSError as exc:
        return ImageInspectionResult(
            class_name=class_name,
            file_path=file_path,
            relative_path=rel_path,
            extension=ext,
            format_category=format_category,
            pil_format="",
            format_mismatch=False,
            is_readable=False,
            error_reason=f"Stat failed: {exc}",
            width=None,
            height=None,
            size_bytes=0,
            blur_score=None,
        )

    if size_bytes == 0:
        return ImageInspectionResult(
            class_name=class_name,
            file_path=file_path,
            relative_path=rel_path,
            extension=ext,
            format_category=format_category,
            pil_format="",
            format_mismatch=False,
            is_readable=False,
            error_reason="Empty zero-byte file",
            width=None,
            height=None,
            size_bytes=0,
            blur_score=None,
        )

    if format_category == "unsupported":
        return ImageInspectionResult(
            class_name=class_name,
            file_path=file_path,
            relative_path=rel_path,
            extension=ext or "<no_extension>",
            format_category="unsupported",
            pil_format="",
            format_mismatch=False,
            is_readable=False,
            error_reason=f"Unsupported file extension '{ext or '<none>'}'",
            width=None,
            height=None,
            size_bytes=size_bytes,
            blur_score=None,
        )

    # Step 1: Verify structural integrity with Pillow and decode EXIF-transposed dimensions
    pil_format = ""
    width: int | None = None
    height: int | None = None
    try:
        with Image.open(file_path) as probe_img:
            pil_format = (probe_img.format or "").upper()
            probe_img.verify()
        with Image.open(file_path) as load_img:
            transposed = ImageOps.exif_transpose(load_img)
            width, height = transposed.size
            transposed.load()
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError) as exc:
        return ImageInspectionResult(
            class_name=class_name,
            file_path=file_path,
            relative_path=rel_path,
            extension=ext,
            format_category=format_category,
            pil_format=pil_format,
            format_mismatch=False,
            is_readable=False,
            error_reason=f"Corrupted or unreadable image (Pillow): {exc}",
            width=None,
            height=None,
            size_bytes=size_bytes,
            blur_score=None,
        )

    # Step 2: Confirm OpenCV can decode pixel data and measure blur variance
    cv_img = read_cv2_image(file_path, cv2.IMREAD_COLOR)
    if cv_img is None or cv_img.size == 0:
        return ImageInspectionResult(
            class_name=class_name,
            file_path=file_path,
            relative_path=rel_path,
            extension=ext,
            format_category=format_category,
            pil_format=pil_format,
            format_mismatch=False,
            is_readable=False,
            error_reason="Unreadable image payload (OpenCV imdecode failed)",
            width=width,
            height=height,
            size_bytes=size_bytes,
            blur_score=None,
        )

    blur_score = round(compute_laplacian_blur_variance(cv_img), 2)
    expected_formats = EXTENSION_TO_EXPECTED_PIL_FORMATS.get(ext, frozenset())
    format_mismatch = bool(pil_format and expected_formats and pil_format not in expected_formats)

    return ImageInspectionResult(
        class_name=class_name,
        file_path=file_path,
        relative_path=rel_path,
        extension=ext,
        format_category=format_category,
        pil_format=pil_format,
        format_mismatch=format_mismatch,
        is_readable=True,
        error_reason="",
        width=width,
        height=height,
        size_bytes=size_bytes,
        blur_score=blur_score,
    )


def compute_sha256(file_path: Path) -> str:
    """Compute hex SHA-256 digest of file bytes."""
    digest = hashlib.sha256()
    with file_path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def compute_dhash(file_path: Path, hash_size: int = 8) -> int | None:
    """
    Compute 64-bit difference hash (dHash) from EXIF-normalized grayscale pixels.
    Returns None if the file cannot be decoded.
    """
    try:
        with Image.open(file_path) as img:
            normalized = ImageOps.exif_transpose(img).convert("L")
            arr = np.asarray(normalized, dtype=np.uint8)
    except Exception:
        cv_gray = read_cv2_image(file_path, cv2.IMREAD_GRAYSCALE)
        if cv_gray is None:
            return None
        arr = cv_gray

    resized = cv2.resize(arr, (hash_size + 1, hash_size), interpolation=cv2.INTER_AREA)
    diff = resized[:, 1:] > resized[:, :-1]
    bits = 0
    for bit in diff.flatten():
        bits = (bits << 1) | int(bool(bit))
    return bits


def hamming_distance(hash_a: int, hash_b: int) -> int:
    """Return Hamming distance between two integer perceptual hashes."""
    return (hash_a ^ hash_b).bit_count()


def compute_raw_inventory_fingerprint(dataset_root: Path, classes: Iterable[str] = CLASSES) -> str:
    """
    Compute a deterministic digest of the current `raw/` file inventory including
    class name, relative path, file size, and SHA-256 content hash so downstream
    splitting detects any file content edits even if size and mtime are unchanged.
    """
    digest = hashlib.sha256()
    for class_name, file_path in iter_raw_files(dataset_root, classes):
        rel = file_path.relative_to(dataset_root).as_posix()
        st = file_path.stat()
        content_sha256 = compute_sha256(file_path)
        digest.update(
            f"{class_name}|{rel}|{st.st_size}|{content_sha256}\n".encode("utf-8")
        )
    return digest.hexdigest()


class UnionFind:
    """Disjoint-set structure for transitive duplicate clustering."""

    def __init__(self, count: int) -> None:
        self.parent = list(range(count))

    def find(self, index: int) -> int:
        while self.parent[index] != index:
            self.parent[index] = self.parent[self.parent[index]]
            index = self.parent[index]
        return index

    def union(self, a: int, b: int) -> None:
        root_a = self.find(a)
        root_b = self.find(b)
        if root_a != root_b:
            if root_a < root_b:
                self.parent[root_b] = root_a
            else:
                self.parent[root_a] = root_b
