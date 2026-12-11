#!/usr/bin/env python3
"""
Parse a UW Anthropology ASE Appointment Document (.docx) into structured JSON/CSV
for seeding the TA Allocation & ASE Policy System.

Zero external dependencies: reads word/document.xml directly via zipfile + ElementTree.
"""

from __future__ import annotations

import csv
import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

W_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
NS = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main"}

SUBFIELD_HEADERS = {
    "ANTHROPOLOGY": "ANTH",
    "ARCHAEOLOGY": "ARCHY",
    "BIOLOGICAL ANTHROPOLOGY": "BIO A",
}

COURSE_HEADING_RE = re.compile(
    r"^(ANTHROPOLOGY|ANTH|ARCHAEOLOGY|ARCHY|BIOLOGICAL\s+ANTHROPOLOGY|BIO\s*A)\s+"
    r"(\d{3}[A-Z]?(?:\s*\(\d+\))?(?:\s*[/&]\s*(?:(?:ANTH|ARCHY|BIO\s*A)\s*)?\d{3}[A-Z]?)*)"
    r"\s*[:\-–—]\s*(.*)$",
    re.IGNORECASE,
)

# Also catch combined titles like:
# "ARCHAEOLOGY 372: Archaeological Field Recording Techniques / ARCHY 373: ..."
PREFIX_NORMALIZE = {
    "ANTHROPOLOGY": "ANTH",
    "ANTH": "ANTH",
    "ARCHAEOLOGY": "ARCHY",
    "ARCHY": "ARCHY",
    "BIOLOGICAL ANTHROPOLOGY": "BIO A",
    "BIO A": "BIO A",
    "BIOA": "BIO A",
}


def normalize_prefix(raw: str) -> str:
    key = re.sub(r"\s+", " ", raw.strip().upper())
    return PREFIX_NORMALIZE.get(key, key)


def read_docx_blocks(docx_path: Path) -> list[dict[str, Any]]:
    with zipfile.ZipFile(docx_path) as zf:
        xml_data = zf.read("word/document.xml")
    root = ET.fromstring(xml_data)
    body = root.find("w:body", NS)
    if body is None:
        raise ValueError("Missing w:body in word/document.xml")

    blocks: list[dict[str, Any]] = []
    for child in body:
        tag = child.tag.split("}")[-1]
        if tag == "p":
            texts = [t.text for t in child.findall(".//w:t", NS) if t.text]
            style_el = child.find("./w:pPr/w:pStyle", NS)
            style = style_el.attrib.get(f"{W_NS}val", "") if style_el is not None else ""
            is_list = child.find("./w:pPr/w:numPr", NS) is not None
            text = re.sub(r"\s+", " ", "".join(texts)).strip()
            if text:
                blocks.append({"type": "p", "style": style, "is_list": is_list, "text": text})
        elif tag == "tbl":
            rows = []
            for tr in child.findall(".//w:tr", NS):
                cells = [
                    re.sub(r"\s+", " ", "".join(t.text for t in tc.findall(".//w:t", NS) if t.text)).strip()
                    for tc in tr.findall("./w:tc", NS)
                ]
                rows.append(cells)
            blocks.append({"type": "tbl", "rows": rows})
    return blocks


def detect_course_heading(block: dict[str, Any]) -> dict[str, Any] | None:
    if block["type"] != "p":
        return None
    text = block["text"]
    # Ignore long narrative sentences that happen to start with a course code
    if len(text) > 180 and block["style"] not in ("Heading1", "Heading2", "Heading3", "Heading4"):
        return None
    m = COURSE_HEADING_RE.match(text)
    if not m:
        return None
    # Verify it is not a list bullet inside a job description or criteria
    if block["is_list"] and block["style"] == "":
        return None
    prefix = normalize_prefix(m.group(1))
    num_part = re.sub(r"\s+", " ", m.group(2).strip())
    title = m.group(3).strip()

    # Handle multi-course headings such as:
    # "ARCHAEOLOGY 372: Archaeological Field Recording Techniques ARCHAEOLOGY 373: ..."
    extra_codes = re.findall(
        r"(ANTHROPOLOGY|ANTH|ARCHAEOLOGY|ARCHY|BIOLOGICAL\s+ANTHROPOLOGY|BIO\s*A)\s*(\d{3}[A-Z]?)",
        title,
        re.IGNORECASE,
    )
    course_code = f"{prefix} {num_part}"
    if extra_codes:
        extras = [f"{normalize_prefix(p)} {n.upper()}" for p, n in extra_codes]
        for ex in extras:
            if ex not in course_code:
                if ex.startswith(prefix + " "):
                    course_code = f"{course_code}/{ex[len(prefix) + 1:]}"
                else:
                    course_code = f"{course_code} / {ex}"

    return {
        "raw_heading": text,
        "subfield": prefix,
        "course_code": course_code,
        "course_num_raw": num_part,
        "title": title,
    }


def detect_summer_only(text_blob: str) -> tuple[str, bool]:
    """Infer quarter notes and whether the course is explicitly marked Summer-only."""
    lower = text_blob.lower()
    has_summer = "summer" in lower
    has_other = any(q in lower for q in ("autumn", "fall", "winter", "spring"))
    summer_only = bool(
        re.search(r"summer\s+(quarter\s+)?only", lower)
        or (re.search(r"offered\s+(in\s+)?summer\b", lower) and not has_other)
    )
    quarters = []
    if "autumn" in lower or "fall" in lower:
        quarters.append("AU")
    if "winter" in lower:
        quarters.append("WI")
    if "spring" in lower:
        quarters.append("SP")
    if has_summer:
        quarters.append("SU")
    return (", ".join(quarters) if quarters else "Unspecified"), summer_only


def parse_ase_document(docx_path: Path) -> dict[str, Any]:
    blocks = read_docx_blocks(docx_path)

    # Locate Part I, Part II, and Appendices (after TOC)
    part1_idx = None
    part2_idx = None
    appendices_idx = None
    for i, b in enumerate(blocks):
        if b["type"] != "p":
            continue
        up = b["text"].upper()
        if part1_idx is None and b["style"] == "Heading1" and up.startswith("PART I:"):
            part1_idx = i
        elif part2_idx is None and b["style"] == "Heading1" and up.startswith("PART II:"):
            part2_idx = i
        elif appendices_idx is None and i > (part2_idx or 0) and b["style"] == "Heading1" and up.startswith("APPENDICES"):
            appendices_idx = i

    if part1_idx is None or part2_idx is None:
        raise ValueError(f"Could not locate Part I ({part1_idx}) and Part II ({part2_idx}) headings")
    if appendices_idx is None:
        appendices_idx = len(blocks)

    part1_blocks = blocks[part1_idx:part2_idx]
    part2_blocks = blocks[part2_idx:appendices_idx]
    appendix_blocks = blocks[appendices_idx:]

    # Parse Part II courses
    courses: list[dict[str, Any]] = []
    current_subfield = ""
    current_course: dict[str, Any] | None = None
    section_mode = "intro"  # intro | job_desc | criteria

    def finalize_course(c: dict[str, Any]) -> None:
        # Clean invisible zero-width spaces from criteria items
        items = [re.sub(r"[\u200b\ufeff]", "", x).strip() for x in c["criteria_items"]]
        items = [x for x in items if x]

        # Extract first criterion starting with optional numbering + "Course Eligibility:"
        raw_elig = ""
        other_criteria: list[str] = []
        found_elig = False
        i = 0
        while i < len(items):
            item = items[i]
            m = re.match(r"^(?:\d+[.)]\s*)?(?:Course\s+Eligibility\s*:\s*)+(.+)$", item, re.IGNORECASE)
            if m and not found_elig:
                raw_elig = m.group(1).strip()
                found_elig = True
                # Join continuation paragraphs when the eligibility line breaks mid-sentence (e.g., ends with ", or")
                while (
                    i + 1 < len(items)
                    and re.search(r"(?:,\s*or|\bor|\band)\s*$", raw_elig, re.IGNORECASE)
                    and not re.match(r"^(?:Minimum Eligibility|Steps outlined|Preference|Course Eligibility)", items[i + 1], re.IGNORECASE)
                ):
                    i += 1
                    raw_elig = f"{raw_elig} {items[i]}".strip()
            else:
                other_criteria.append(item)
            i += 1

        # Handle explicit cross-reference such as "As for BIO A 101"
        cross_ref = None
        if not found_elig and len(other_criteria) == 1:
            xm = re.match(r"^As\s+for\s+(.+)$", other_criteria[0], re.IGNORECASE)
            if xm:
                cross_ref = xm.group(1).strip()

        c["raw_course_eligibility"] = raw_elig
        c["cross_reference_course"] = cross_ref
        c["missing_eligibility_prefix"] = (not found_elig) and (cross_ref is None)
        c["other_criteria"] = other_criteria
        c["job_description"] = "\n".join(c["job_desc_lines"]).strip()
        q_str, is_summer_only = detect_summer_only(
            f"{c['raw_heading']}\n{c['job_description']}\n{raw_elig}\n" + "\n".join(other_criteria)
        )
        c["quarters_detected"] = q_str
        c["summer_only"] = is_summer_only
        del c["job_desc_lines"]
        courses.append(c)

    for b in part2_blocks[1:]:
        if b["type"] != "p":
            continue
        text = b["text"]
        up = text.upper()

        # Subfield divider heading
        if b["style"] == "Heading1" and not detect_course_heading(b):
            if "ANTHROPOLOGY" in up and "BIOLOGICAL" not in up and "ARCHAEOLOGY" not in up:
                current_subfield = "ANTH"
                continue
            if "ARCHAEOLOGY" in up:
                current_subfield = "ARCHY"
                continue
            if "BIOLOGICAL ANTHROPOLOGY" in up:
                current_subfield = "BIO A"
                continue

        ch = detect_course_heading(b)
        if ch:
            if current_course is not None:
                finalize_course(current_course)
            current_course = {
                "subfield": ch["subfield"] or current_subfield,
                "course_code": ch["course_code"],
                "course_num_raw": ch["course_num_raw"],
                "title": ch["title"],
                "raw_heading": ch["raw_heading"],
                "job_desc_lines": [],
                "criteria_items": [],
            }
            section_mode = "job_desc"
            continue

        if current_course is None:
            continue

        if re.match(r"^SELECTION\s+CRITERIA\b", up):
            section_mode = "criteria"
            continue
        if re.match(r"^(JOB\s+DESCRIPTION\s+AND\s+ELIGIBILITY\s+REQUIREMENTS|DESCRIPTION\s+OF\s+JOB\s+RESPONSIBILITIES)\b", up):
            section_mode = "job_desc"
            continue

        if section_mode == "criteria":
            current_course["criteria_items"].append(text)
        else:
            current_course["job_desc_lines"].append(text)

    if current_course is not None:
        finalize_course(current_course)

    # Parse Appendix III revision log table
    revision_log = []
    for b in appendix_blocks:
        if b["type"] == "tbl" and b["rows"]:
            headers = b["rows"][0]
            for r in b["rows"][1:]:
                if any(cell.strip() for cell in r):
                    revision_log.append(dict(zip(headers, r)))

    return {
        "source_file": docx_path.name,
        "document_title": blocks[0]["text"] if blocks else "",
        "part1_paragraph_count": len(part1_blocks),
        "part1_paragraphs": [b for b in part1_blocks if b["type"] == "p"],
        "course_count": len(courses),
        "courses": courses,
        "revision_log": revision_log,
    }


def main() -> None:
    base_dir = Path(__file__).resolve().parent.parent
    docx_path = Path(sys.argv[1]) if len(sys.argv) > 1 else base_dir / "2027-28 ASE Document.docx"
    out_dir = base_dir / "data"
    out_dir.mkdir(parents=True, exist_ok=True)

    parsed = parse_ase_document(docx_path)
    json_path = out_dir / "ase_2027_28_parsed.json"
    json_path.write_text(json.dumps(parsed, indent=2, ensure_ascii=False), encoding="utf-8")

    csv_path = out_dir / "ase_2027_28_courses_raw.csv"
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow([
            "Subfield",
            "Course_Code",
            "Title",
            "Quarters_Detected",
            "Summer_Only",
            "Missing_Elig_Prefix",
            "Raw_Course_Eligibility",
            "Other_Criteria_Count",
            "Job_Description_Chars",
        ])
        for c in parsed["courses"]:
            writer.writerow([
                c["subfield"],
                c["course_code"],
                c["title"],
                c["quarters_detected"],
                c["summer_only"],
                c["missing_eligibility_prefix"],
                c["raw_course_eligibility"],
                len(c["other_criteria"]),
                len(c["job_description"]),
            ])

    print(f"Parsed {parsed['course_count']} Part II courses -> {json_path}")
    print(f"Revision log entries: {len(parsed['revision_log'])}")
    print("\n--- ALL PART II COURSES & RAW COURSE ELIGIBILITY ---")
    for idx, c in enumerate(parsed["courses"], 1):
        flag = " [MISSING_PREFIX!]" if c["missing_eligibility_prefix"] else ""
        sflag = " [SUMMER_ONLY]" if c["summer_only"] else ""
        print(f"{idx:2d}. [{c['subfield']:5s}] {c['course_code']:18s} | {c['title']}{flag}{sflag}")
        if c["raw_course_eligibility"]:
            print(f"    ELIG: {c['raw_course_eligibility']}")
        else:
            print(f"    CRITERIA ITEMS: {c['criteria_items']}")


if __name__ == "__main__":
    main()
