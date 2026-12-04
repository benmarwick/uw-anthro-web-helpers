#!/usr/bin/env python3
"""
Flexible 10-year UW Time Schedule -> MyGrad / UW NetID prior-TA matcher.

Matches scraped UW Time Schedule instructor names ("Last,First M.") against
MyGrad / Graduate Review System `Students` records (`Email`, `Name`,
`Preferred_First`, `Program`, `Subfield`) and merges optional legacy TA sheets.

Handles real-world name variation:
  - irregular spacing, punctuation, and capitalization
  - Unicode accents / diacritics (e.g., García -> garcia)
  - middle names and middle initials added or omitted
  - preferred first names (e.g., "Ben" vs. "Benjamin")
  - multi-part surnames (e.g., "van der Berg", "De La Cruz") and hyphenated surnames
  - surname + first-initial fallback and fuzzy typo flagging (difflib)

Every matched row is keyed by the student's UW NetID email (`<uwnetid>@uw.edu`)
and tagged with a match confidence (`EXACT`, `NORMALIZED`, `PREFERRED_NAME`,
`SURNAME_INITIAL`, `FUZZY_REVIEW`) so ambiguous matches are easy to audit.
"""

from __future__ import annotations

import argparse
import csv
import difflib
import json
import re
import unicodedata
from dataclasses import dataclass
from pathlib import Path
from typing import Any

GRAD_RANKS = (
    "teaching assistant",
    "pre-doctoral associate",
    "pre-doctoral instructor",
    "predoctoral instructor",
)

SURNAME_PARTICLES = {
    "da", "das", "de", "del", "della", "den", "der", "di", "dos", "du",
    "la", "le", "lo", "op", "st", "st.", "ten", "ter", "van", "von",
}


def strip_accents(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in nfkd if not unicodedata.combining(ch))


def clean_token(text: str) -> str:
    text = strip_accents(text or "")
    text = re.sub(r"[\{\(][^}\)]*[\}\)]", " ", text)  # drop parenthetical pronouns/nicknames
    text = re.sub(r"[^a-zA-Z0-9\s\-']", " ", text)
    text = re.sub(r"\s+", " ", text).strip().lower()
    return text


def split_surname_parts(surname_raw: str) -> list[str]:
    cleaned = clean_token(surname_raw)
    if not cleaned:
        return []
    # Keep both hyphen-joined and space-split variants
    return [p for p in re.split(r"[\s\-]+", cleaned) if p]


@dataclass
class StudentRecord:
    email: str
    raw_name: str
    preferred_first: str
    program: str
    subfield: str
    first_tokens: list[str]
    last_tokens: list[str]
    all_first_variants: set[str]
    surname_keys: set[str]


def parse_person_name(raw: str) -> tuple[list[str], list[str]]:
    """
    Parse either "Last, First Middle" or "First Middle Last" (including
    multi-part surnames like "de la Cruz" or "van Berg") into
    (first_and_middle_tokens, surname_tokens).
    """
    s = (raw or "").strip()
    if not s:
        return [], []
    if "," in s:
        last_part, first_part = s.split(",", 1)
        last_tokens = split_surname_parts(last_part)
        first_tokens = [t for t in clean_token(first_part).split() if t]
        return first_tokens, last_tokens

    tokens = [t for t in clean_token(s).split() if t]
    if len(tokens) == 1:
        return [], tokens
    # Walk backward from the end collecting multi-part surname particles
    idx = len(tokens) - 1
    while idx > 1 and tokens[idx - 1] in SURNAME_PARTICLES:
        idx -= 1
    first_tokens = tokens[:idx]
    last_tokens = split_surname_parts(" ".join(tokens[idx:]))
    return first_tokens, last_tokens


def build_student_record(row: dict[str, str]) -> StudentRecord | None:
    email = (row.get("Email") or row.get("email") or row.get("UW_Email") or "").strip().lower()
    if not email:
        netid = (row.get("NetID") or row.get("UW_NetID") or "").strip().lower()
        if netid:
            email = netid if "@" in netid else f"{netid}@uw.edu"
    name = (row.get("Name") or row.get("Student_Name") or row.get("Full_Name") or "").strip()
    if not name:
        first = (row.get("First_Name") or row.get("First Name") or "").strip()
        last = (row.get("Last_Name") or row.get("Last Name") or "").strip()
        name = f"{first} {last}".strip()
    if not email or not name:
        return None

    pref = (row.get("Preferred_First") or row.get("Preferred First") or "").strip()
    first_tokens, last_tokens = parse_person_name(name)

    first_variants: set[str] = set()
    if first_tokens:
        first_variants.add(first_tokens[0])
        first_variants.add(" ".join(first_tokens))
    if pref:
        pref_toks = [t for t in clean_token(pref).split() if t]
        if pref_toks:
            first_variants.add(pref_toks[0])
            first_variants.add(" ".join(pref_toks))

    surname_keys: set[str] = set()
    if last_tokens:
        surname_keys.add(" ".join(last_tokens))
        surname_keys.add("".join(last_tokens))
        # Also allow matching the final or non-particle surname token for multi-part/hyphenated surnames
        non_particle = [t for t in last_tokens if t not in SURNAME_PARTICLES]
        if non_particle:
            surname_keys.add(" ".join(non_particle))
            surname_keys.add(non_particle[-1])
            if len(non_particle) > 1:
                surname_keys.add(non_particle[0])

    return StudentRecord(
        email=email,
        raw_name=name,
        preferred_first=pref,
        program=(row.get("Program") or "").strip(),
        subfield=(row.get("Subfield") or "").strip(),
        first_tokens=first_tokens,
        last_tokens=last_tokens,
        all_first_variants=first_variants,
        surname_keys=surname_keys,
    )


def match_instructor_to_student(
    raw_instructor: str,
    students: list[StudentRecord],
) -> tuple[StudentRecord | None, str, float]:
    """
    Match a Time Schedule / CEC instructor name to a StudentRecord.
    Returns (StudentRecord | None, match_tier, score).
    """
    first_toks, last_toks = parse_person_name(raw_instructor)
    if not last_toks:
        return None, "UNMATCHED", 0.0

    cand_first = first_toks[0] if first_toks else ""
    cand_first_full = " ".join(first_toks)
    cand_last_full = " ".join(last_toks)
    cand_last_joined = "".join(last_toks)
    cand_last_non_particle = [t for t in last_toks if t not in SURNAME_PARTICLES]
    cand_last_keys = {cand_last_full, cand_last_joined}
    if cand_last_non_particle:
        cand_last_keys.add(" ".join(cand_last_non_particle))
        cand_last_keys.add(cand_last_non_particle[-1])

    # 1. Exact full surname + first name (or preferred first)
    exact_hits = []
    norm_hits = []
    pref_hits = []
    init_hits = []

    for st in students:
        full_last_match = (
            cand_last_full == " ".join(st.last_tokens)
            or cand_last_joined == "".join(st.last_tokens)
        )
        partial_last_match = bool(cand_last_keys & st.surname_keys)
        if not (full_last_match or partial_last_match):
            continue

        st_first = st.first_tokens[0] if st.first_tokens else ""
        st_pref = clean_token(st.preferred_first).split()[0] if clean_token(st.preferred_first) else ""

        if full_last_match and cand_first and cand_first == st_first:
            exact_hits.append(st)
        elif partial_last_match and cand_first and (cand_first == st_first or cand_first_full in st.all_first_variants):
            norm_hits.append(st)
        elif (full_last_match or partial_last_match) and cand_first and st_pref and cand_first == st_pref:
            pref_hits.append(st)
        elif (full_last_match or partial_last_match) and cand_first:
            # First initial or prefix match (e.g., "B." or "Ben" vs "Benjamin")
            if (
                (len(cand_first) == 1 and st_first.startswith(cand_first))
                or (st_first and len(cand_first) >= 3 and (st_first.startswith(cand_first) or cand_first.startswith(st_first)))
                or (st_pref and len(cand_first) == 1 and st_pref.startswith(cand_first))
            ):
                init_hits.append(st)

    if len(exact_hits) == 1:
        return exact_hits[0], "EXACT", 1.0
    if len(norm_hits) == 1:
        return norm_hits[0], "NORMALIZED", 0.95
    if len(pref_hits) == 1:
        return pref_hits[0], "PREFERRED_NAME", 0.93
    if len(init_hits) == 1:
        return init_hits[0], "INITIAL_OR_PREFIX", 0.88

    # 2. Fuzzy fallback on full normalized "first last" string for minor spelling typos
    cand_str = f"{cand_first} {cand_last_full}".strip()
    best_st = None
    best_ratio = 0.0
    for st in students:
        st_first = st.first_tokens[0] if st.first_tokens else ""
        st_str = f"{st_first} {' '.join(st.last_tokens)}".strip()
        ratio = difflib.SequenceMatcher(None, cand_str, st_str).ratio()
        if ratio > best_ratio:
            best_ratio = ratio
            best_st = st

    if best_st is not None and best_ratio >= 0.86:
        return best_st, "FUZZY_REVIEW", round(best_ratio, 3)

    return None, "UNMATCHED", round(best_ratio, 3)


def load_students_csv(path: Path) -> list[StudentRecord]:
    out = []
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            rec = build_student_record(row)
            if rec:
                out.append(rec)
    return out


def load_timeschd(path: Path) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    if path.suffix.lower() == ".json":
        data = json.loads(path.read_text(encoding="utf-8"))
        return data.get("rows", []), data.get("cec_rows", [])
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f)), []


def normalize_quarter(q: str) -> str:
    s = (q or "").strip().upper()
    m = re.match(r"^(AUT|AU|WIN|WI|SPR|SP|SUM|SU)\s*(\d{2,4})$", s)
    if not m:
        return s
    qmap = {"AUT": "AUT", "AU": "AUT", "WIN": "WIN", "WI": "WIN", "SPR": "SPR", "SP": "SPR", "SUM": "SUM", "SU": "SUM"}
    yr = m.group(2)
    yr = f"20{yr}" if len(yr) == 2 else yr
    return f"{qmap[m.group(1)]}{yr}"


def run_matching(
    ts_rows: list[dict[str, Any]],
    cec_rows: list[dict[str, Any]],
    students: list[StudentRecord],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    # Build CEC lookup: (quarter, course_code, normalized_last) -> rank
    cec_index: dict[tuple[str, str, str], str] = {}
    for cr in cec_rows:
        _, lt = parse_person_name(cr.get("name", ""))
        if lt:
            key = (normalize_quarter(cr.get("quarter", "")), cr.get("course_code", "").upper(), " ".join(lt))
            cec_index[key] = cr.get("rank", "")

    matched_dedup: dict[tuple[str, str, str], dict[str, Any]] = {}
    unmatched: dict[tuple[str, str, str], dict[str, Any]] = {}

    for row in ts_rows:
        raw_name = (row.get("instructor_raw") or "").strip()
        if not raw_name:
            continue
        quarter = normalize_quarter(row.get("quarter", ""))
        course_code = re.sub(r"\s+", " ", (row.get("course_code") or "").strip().upper())
        sec_type = (row.get("section_type") or "").strip().upper()
        section = (row.get("section") or "").strip().upper()

        _, lt = parse_person_name(raw_name)
        cec_rank = cec_index.get((quarter, course_code, " ".join(lt)), "") if lt else ""
        is_grad_rank = any(gr in cec_rank.lower() for gr in GRAD_RANKS)

        st, tier, score = match_instructor_to_student(raw_name, students)
        if st:
            key = (st.email, quarter, course_code)
            existing = matched_dedup.get(key)
            if not existing:
                matched_dedup[key] = {
                    "Student_Email": st.email,
                    "Student_Name": st.raw_name,
                    "Program": st.program,
                    "Subfield": st.subfield,
                    "Quarter": quarter,
                    "Course_Code": course_code,
                    "Sections": section,
                    "Section_Types": sec_type,
                    "Time_Schedule_Raw_Name": raw_name,
                    "CEC_Rank": cec_rank,
                    "Match_Confidence": tier,
                    "Match_Score": score,
                    "Source": "UW_Time_Schedule_10yr",
                    "Verified": "TRUE" if tier in ("EXACT", "NORMALIZED", "PREFERRED_NAME") else "NEEDS_REVIEW",
                }
            else:
                if section and section not in existing["Sections"].split(", "):
                    existing["Sections"] = f"{existing['Sections']}, {section}".strip(", ")
                if sec_type and sec_type not in existing["Section_Types"].split(", "):
                    existing["Section_Types"] = f"{existing['Section_Types']}, {sec_type}".strip(", ")
                if cec_rank and not existing["CEC_Rank"]:
                    existing["CEC_Rank"] = cec_rank
        else:
            # Only surface unmatched quiz/lab/grad-ranked rows so faculty lectures don't clutter review
            if sec_type in ("QZ", "LB", "SM") or is_grad_rank:
                ukey = (raw_name.upper(), quarter, course_code)
                if ukey not in unmatched:
                    unmatched[ukey] = {
                        "Time_Schedule_Raw_Name": raw_name,
                        "Quarter": quarter,
                        "Course_Code": course_code,
                        "Section": section,
                        "Section_Type": sec_type,
                        "CEC_Rank": cec_rank,
                        "Best_Score": score,
                    }

    matched_list = sorted(matched_dedup.values(), key=lambda x: (x["Student_Email"], x["Quarter"], x["Course_Code"]))
    unmatched_list = sorted(unmatched.values(), key=lambda x: (x["Time_Schedule_Raw_Name"], x["Quarter"], x["Course_Code"]))
    return matched_list, unmatched_list


def self_test() -> None:
    """Verify flexible name matching edge cases without requiring live UW data."""
    sample_students = [
        build_student_record({"Email": "jgarcia@uw.edu", "Name": "María Elena García-López", "Preferred_First": "Maria", "Program": "Sociocultural PhD", "Subfield": "ANTH"}),
        build_student_record({"Email": "bvander@uw.edu", "Name": "Benjamin  van der Berg", "Preferred_First": "Ben", "Program": "Archaeology PhD", "Subfield": "ARCHY"}),
        build_student_record({"Email": "zkoval@uw.edu", "Name": "Zdena A. Koval", "Preferred_First": "", "Program": "Biological Anthropology PhD", "Subfield": "BIO A"}),
    ]
    students = [s for s in sample_students if s is not None]

    cases = [
        ("Garcia-Lopez, Maria", "jgarcia@uw.edu"),
        ("GARCIA, MARIA E.", "jgarcia@uw.edu"),
        ("van der Berg, Ben", "bvander@uw.edu"),
        ("Van Der Berg, Benjamin J", "bvander@uw.edu"),
        ("Koval,Zdena", "zkoval@uw.edu"),
        ("Koval, Z.", "zkoval@uw.edu"),
        ("Kovall, Zdena", "zkoval@uw.edu"),  # minor typo -> FUZZY_REVIEW
    ]
    for raw, expected_email in cases:
        st, tier, score = match_instructor_to_student(raw, students)
        assert st is not None and st.email == expected_email, f"Failed {raw}: got {st} ({tier}, {score})"
        print(f"  PASS: {raw:28s} -> {st.email:18s} [{tier} {score}]")
    print("All flexible name-matching self-tests passed.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Match 10-year UW Time Schedule scrape against MyGrad Students CSV")
    parser.add_argument("--timeschd", type=Path, help="Path to timeschd_10yr_anthro_raw.json or .csv")
    parser.add_argument("--students", type=Path, help="Path to Students.csv exported from Graduate Review System or MyGrad")
    parser.add_argument("--out-dir", type=Path, default=Path(__file__).resolve().parent.parent / "data")
    parser.add_argument("--self-test", action="store_true", help="Run built-in flexible name matching tests")
    args = parser.parse_args()

    if args.self_test:
        self_test()
        return

    if not args.timeschd or not args.students:
        parser.error("Provide both --timeschd and --students (or run --self-test).")

    students = load_students_csv(args.students)
    ts_rows, cec_rows = load_timeschd(args.timeschd)
    matched, unmatched = run_matching(ts_rows, cec_rows, students)

    args.out_dir.mkdir(parents=True, exist_ok=True)
    matched_csv = args.out_dir / "seed_Student_TA_History.csv"
    if matched:
        with matched_csv.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(matched[0].keys()))
            writer.writeheader()
            writer.writerows(matched)

    unmatched_csv = args.out_dir / "timeschd_unmatched_review.csv"
    if unmatched:
        with unmatched_csv.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(unmatched[0].keys()))
            writer.writeheader()
            writer.writerows(unmatched)

    print(f"Loaded {len(students)} students and {len(ts_rows)} Time Schedule rows.")
    print(f"Matched {len(matched)} student-quarter-course TA records -> {matched_csv}")
    print(f"Unmatched quiz/lab/grad rows for review: {len(unmatched)} -> {unmatched_csv}")


if __name__ == "__main__":
    main()
