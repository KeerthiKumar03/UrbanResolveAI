# UrbanResolve AI – Dataset Manifest

## 1. Dataset Overview

Project: UrbanResolve AI

Task: Seven-class image classification using YOLOv8n Classification.

Classes:
1. pothole
2. garbage
3. water_leak
4. drainage
5. streetlight
6. tree_hazard
7. non_civic

## 2. Dataset Sources

No external datasets have been approved or imported yet.

| Dataset | Source URL | Licence | Status |
|---|---|---|---|
| Pending | Pending | Pending | Not imported |

## 3. Dataset Counts

| Category | Raw | Train | Validation | Test |
|---|---:|---:|---:|---:|
| pothole | 0 | 0 | 0 | 0 |
| garbage | 0 | 0 | 0 | 0 |
| water_leak | 0 | 0 | 0 | 0 |
| drainage | 0 | 0 | 0 | 0 |
| streetlight | 0 | 0 | 0 | 0 |
| tree_hazard | 0 | 0 | 0 | 0 |
| non_civic | 0 | 0 | 0 | 0 |

## 4. Data Cleaning & Preparation Tooling

Implemented non-destructive scripts under `ai-service/scripts/`:

- `dataset_audit.py` — Validates file extensions, Pillow/OpenCV readability, EXIF-normalized dimensions, minimum size flags, and OpenCV Laplacian blur variance, exporting `reports/dataset_audit_report.csv`.
- `dataset_deduplicate.py` — Computes SHA-256 + 64-bit dHash perceptual hashes across raw classes, clusters suspected exact/near duplicates, and exports `reports/duplicate_report.csv` and `reports/duplicate_groups.json` for manual review.
- `dataset_split.py` — Enforces valid raw images, completed duplicate-group review, non-overwrite protection, and reproducible `70:15:15` copy-based splitting (`seed=42`) while keeping duplicate clusters in the same split.

Planned checks:
- Image readability and corruption.
- Image dimensions and resolution.
- Blur and image quality.
- Exact and near-duplicate detection.
- Manual category relevance review.

## 5. Dataset Splitting

Planned split:
- Training: 70%
- Validation: 15%
- Testing: 15%

Status: Splitting has **not** been executed yet because no dataset images have been imported. Splitting will run only after deduplication and manual relevance review.

## 6. Licensing and Attribution

All external datasets must have verified licences and required attribution before inclusion.

## 7. Notes

Dataset collection and preparation are pending.

No model training has been performed.