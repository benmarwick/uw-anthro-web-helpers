#!/usr/bin/env python3
"""
Build the normalized 2027-28 seed tables (Courses, Criteria_Catalog,
Course_Criteria_Map) and a human-readable review table from
data/ase_2027_28_parsed.json.

Applies the finalized UW Anthropology normalization rules:
  - Excludes Summer-only courses from the academic-year application catalog
    (keeps courses taught in Summer + Aut/Win/Spr).
  - Removes preference phrasing unless meaning changes (e.g., BIO A 201).
  - Standardizes verbs (taken -> completed where appropriate; keeps taken for
    attendance-only wording such as ARCHY 101).
  - Replaces vague references ("the course", "comparable course") with specific
    course codes.
  - Splits alternative paths into paired rows (Alt_Group_ID), adding ", or" to
    the first item and removing leading "Alternatively" from the second.
  - Combines shared/related criteria via explicit SATISFIES and RELEVANT rows in
    Course_Criteria_Map.
  - Groups into ANTH, ARCHY, BIO A and sorts numerically by the lowest
    SATISFIES course number within each subfield.
"""

from __future__ import annotations

import csv
import json
import re
from pathlib import Path
from typing import Any

# Clean course code normalization (e.g., "BIO A 388 (1)" -> "BIO A 388")
CODE_CLEAN_MAP = {
    "BIO A 388 (1)": "BIO A 388",
    "BIO A 389 (2)": "BIO A 389",
}

TOC_TITLE_FALLBACKS = {
    "BIO A 208": "Sex and Evolution",
}

# Curated canonical criteria for 2027-28 derived directly from all 40 Part II courses.
# Each entry defines:
#   id: stable Criterion_ID
#   subfield: ANTH | ARCHY | BIO A
#   alt_group: shared ID linking split "..., or" alternatives (or "")
#   alt_order: 1, 2, ... within alt_group (0 if standalone)
#   prompt: standardized criterion text (WITHOUT trailing parenthetical; rendered dynamically!)
#   satisfies: list of canonical course codes satisfied by this criterion
#   relevant: list of canonical course codes for which this criterion is relevant
#   match_rule: structured JSON rule for zero-grade in-browser MyGrad transcript evaluation
#               and/or Student_TA_History matching (written to Criteria_Catalog.Match_Rule_JSON)
CRITERIA_SEED: list[dict[str, Any]] = [
    # ===================== ANTH (11 courses) =====================
    {
        "id": "CRIT-ANTH-01A",
        "subfield": "ANTH",
        "alt_group": "ALT-ANTH-203",
        "alt_order": 1,
        "prompt": "Background in linguistic anthropology and ANTH 503 (or instructor-approved equivalent coursework) completed, or",
        "satisfies": ["ANTH 203"],
        "relevant": [],
        "match_rule": {"kind": "ANY_OF", "prefillMode": "AUTO_CHECK", "courses": ["ANTH 503"], "minCount": 1},
    },
    {
        "id": "CRIT-ANTH-01B",
        "subfield": "ANTH",
        "alt_group": "ALT-ANTH-203",
        "alt_order": 2,
        "prompt": "Previously held a TA appointment in ANTH 203",
        "satisfies": ["ANTH 203"],
        "relevant": [],
        "match_rule": {"kind": "PRIOR_TA", "prefillMode": "AUTO_CHECK", "priorTaCourses": ["ANTH 203"]},
    },
    {
        "id": "CRIT-ANTH-02",
        "subfield": "ANTH",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "Familiarity with the principles of ethnographic research and writing",
        "satisfies": ["ANTH 204"],
        "relevant": [],
        "match_rule": {"kind": "SELF_REPORT", "reason": "non_transcript"},
    },
    {
        "id": "CRIT-ANTH-03A",
        "subfield": "ANTH",
        "alt_group": "ALT-ANTH-SOC",
        "alt_order": 1,
        "prompt": "One upper-level (400/500) course in Sociocultural Anthropology completed, or",
        "satisfies": ["ANTH 211", "ANTH 213", "ANTH 305"],
        "relevant": ["ANTH 311"],
        "match_rule": {"kind": "SELF_REPORT", "reason": "topic_or_syllabus_dependent"},
    },
    {
        "id": "CRIT-ANTH-03B",
        "subfield": "ANTH",
        "alt_group": "ALT-ANTH-SOC",
        "alt_order": 2,
        "prompt": "Previous work as a TA for ANTH 211 or ANTH 213",
        "satisfies": ["ANTH 211", "ANTH 213"],
        "relevant": [],
        "match_rule": {"kind": "PRIOR_TA", "prefillMode": "AUTO_CHECK", "priorTaCourses": ["ANTH 211", "ANTH 213"]},
    },
    {
        "id": "CRIT-ANTH-04A",
        "subfield": "ANTH",
        "alt_group": "ALT-ANTH-215",
        "alt_order": 1,
        "prompt": "One upper-level (400/500) course in Medical Anthropology completed, or",
        "satisfies": ["ANTH 215"],
        "relevant": ["ANTH 377"],
        "match_rule": {"kind": "SELF_REPORT", "reason": "topic_or_syllabus_dependent"},
    },
    {
        "id": "CRIT-ANTH-04B",
        "subfield": "ANTH",
        "alt_group": "ALT-ANTH-215",
        "alt_order": 2,
        "prompt": "Previous work as a TA for ANTH 215",
        "satisfies": ["ANTH 215"],
        "relevant": [],
        "match_rule": {"kind": "PRIOR_TA", "prefillMode": "AUTO_CHECK", "priorTaCourses": ["ANTH 215"]},
    },
    {
        "id": "CRIT-ANTH-05",
        "subfield": "ANTH",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "Familiarity with anthropological theories about gender and sexuality",
        "satisfies": ["ANTH 269"],
        "relevant": [],
        "match_rule": {"kind": "SELF_REPORT", "reason": "non_transcript"},
    },
    {
        "id": "CRIT-ANTH-06",
        "subfield": "ANTH",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "ANTH 565 or equivalent coursework in Sociocultural Anthropological theory, Science and Technology Studies, or Medical Anthropology completed",
        "satisfies": ["ANTH 303"],
        "relevant": [],
        "match_rule": {"kind": "ANY_OF", "prefillMode": "AUTO_CHECK", "courses": ["ANTH 565"], "minCount": 1},
    },
    {
        "id": "CRIT-ANTH-07A",
        "subfield": "ANTH",
        "alt_group": "ALT-ANTH-311",
        "alt_order": 1,
        "prompt": "One upper-level (400/500) course in Sociocultural Anthropology or an upper-division course about globalization completed, or",
        "satisfies": ["ANTH 311"],
        "relevant": ["ANTH 211", "ANTH 213", "ANTH 305"],
        "match_rule": {"kind": "SELF_REPORT", "reason": "topic_or_syllabus_dependent"},
    },
    {
        "id": "CRIT-ANTH-07B",
        "subfield": "ANTH",
        "alt_group": "ALT-ANTH-311",
        "alt_order": 2,
        "prompt": "Prior teaching or research experience in food issues, or participation in social movements focused on food politics",
        "satisfies": ["ANTH 311"],
        "relevant": [],
        "match_rule": {"kind": "SELF_REPORT", "reason": "non_transcript"},
    },
    {
        "id": "CRIT-ANTH-08",
        "subfield": "ANTH",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "Core course sequence in Sociocultural Anthropology (ANTH 565, ANTH 566, and ANTH 567) completed",
        "satisfies": ["ANTH 322"],
        "relevant": ["ANTH 303"],
        "match_rule": {"kind": "ALL_OF", "prefillMode": "AUTO_CHECK", "courses": ["ANTH 565", "ANTH 566", "ANTH 567"]},
    },
    {
        "id": "CRIT-ANTH-09",
        "subfield": "ANTH",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "One upper-level (400/500) course in Medical Anthropology and Global Health completed",
        "satisfies": ["ANTH 377"],
        "relevant": ["ANTH 215"],
        "match_rule": {"kind": "SELF_REPORT", "reason": "topic_or_syllabus_dependent"},
    },

    # ===================== ARCHY (12 courses) =====================
    {
        "id": "CRIT-ARCHY-01A",
        "subfield": "ARCHY",
        "alt_group": "ALT-ARCHY-101",
        "alt_order": 1,
        "prompt": "Coursework in environmental anthropology or archaeology completed, or",
        "satisfies": ["ARCHY 101"],
        "relevant": [],
        "match_rule": {"kind": "PREFIX_LEVEL", "prefillMode": "AUTO_CHECK", "prefixes": ["ARCHY"], "minLevel": 100, "maxLevel": 599, "excludeNumbers": [499, 600, 700, 800], "minCount": 1},
    },
    {
        "id": "CRIT-ARCHY-01B",
        "subfield": "ARCHY",
        "alt_group": "ALT-ARCHY-101",
        "alt_order": 2,
        "prompt": "Previously taken or TA'd for ARCHY 101 (at least one TA must meet this criterion)",
        "satisfies": ["ARCHY 101"],
        "relevant": [],
        "match_rule": {"kind": "ANY_OF", "prefillMode": "AUTO_CHECK", "courses": ["ARCHY 101"], "minCount": 1, "priorTaCourses": ["ARCHY 101"]},
    },
    {
        "id": "CRIT-ARCHY-02A",
        "subfield": "ARCHY",
        "alt_group": "ALT-ARCHY-105",
        "alt_order": 1,
        "prompt": "One upper-level (400/500) Archaeology course completed, or",
        "satisfies": ["ARCHY 105", "ARCHY 205", "ARCHY 269"],
        "relevant": [],
        "match_rule": {"kind": "PREFIX_LEVEL", "prefillMode": "AUTO_CHECK", "prefixes": ["ARCHY"], "minLevel": 400, "maxLevel": 599, "excludeNumbers": [499, 600, 700, 800], "minCount": 1},
    },
    {
        "id": "CRIT-ARCHY-02B",
        "subfield": "ARCHY",
        "alt_group": "ALT-ARCHY-105",
        "alt_order": 2,
        "prompt": "Previously been a TA for ARCHY 105",
        "satisfies": ["ARCHY 105"],
        "relevant": [],
        "match_rule": {"kind": "PRIOR_TA", "prefillMode": "AUTO_CHECK", "priorTaCourses": ["ARCHY 105"]},
    },
    {
        "id": "CRIT-ARCHY-03",
        "subfield": "ARCHY",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "Archaeological field school experience",
        "satisfies": ["ARCHY 205"],
        "relevant": [],
        "match_rule": {"kind": "SELF_REPORT", "reason": "non_transcript"},
    },
    {
        "id": "CRIT-ARCHY-04",
        "subfield": "ARCHY",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "One or more 400-level courses in ARCHY/ANTH/BIO A teaching R and Quarto for data analysis and visualization completed",
        "satisfies": ["ARCHY 208"],
        "relevant": [],
        "match_rule": {"kind": "SELF_REPORT", "reason": "topic_or_syllabus_dependent"},
    },
    {
        "id": "CRIT-ARCHY-05A",
        "subfield": "ARCHY",
        "alt_group": "ALT-ARCHY-212",
        "alt_order": 1,
        "prompt": "One archaeology course related to the archaeology of Western Asia and Africa completed, or",
        "satisfies": ["ARCHY 212"],
        "relevant": [],
        "match_rule": {"kind": "SELF_REPORT", "reason": "topic_or_syllabus_dependent"},
    },
    {
        "id": "CRIT-ARCHY-05B",
        "subfield": "ARCHY",
        "alt_group": "ALT-ARCHY-212",
        "alt_order": 2,
        "prompt": "Previously held a TA appointment in ARCHY 212",
        "satisfies": ["ARCHY 212"],
        "relevant": [],
        "match_rule": {"kind": "PRIOR_TA", "prefillMode": "AUTO_CHECK", "priorTaCourses": ["ARCHY 212"]},
    },
    {
        "id": "CRIT-ARCHY-06A",
        "subfield": "ARCHY",
        "alt_group": "ALT-ARCHY-235",
        "alt_order": 1,
        "prompt": "ARCHY 535 completed with a grade of 3.8 or above, or",
        "satisfies": ["ARCHY 235/535"],
        "relevant": [],
        "match_rule": {"kind": "ANY_OF", "prefillMode": "AUTO_CHECK", "courses": ["ARCHY 535"], "minCount": 1, "minGrade": 3.8},
    },
    {
        "id": "CRIT-ARCHY-06B",
        "subfield": "ARCHY",
        "alt_group": "ALT-ARCHY-235",
        "alt_order": 2,
        "prompt": "Competency in Python programming, Notebooks, and Pandas (subject to instructor evaluation)",
        "satisfies": ["ARCHY 235/535"],
        "relevant": [],
        "match_rule": {"kind": "SELF_REPORT", "reason": "non_transcript"},
    },
    {
        "id": "CRIT-ARCHY-07A",
        "subfield": "ARCHY",
        "alt_group": "ALT-ARCHY-372",
        "alt_order": 1,
        "prompt": "Expertise in archaeological field mapping techniques through ARCHY 372/373 or a comparable course (grade of 3.8 or above) and a valid driver's license, or",
        "satisfies": ["ARCHY 372/373"],
        "relevant": [],
        "match_rule": {"kind": "ANY_OF", "prefillMode": "SUGGEST_CONFIRM", "courses": ["ARCHY 372", "ARCHY 373"], "minCount": 1, "minGrade": 3.8, "confirmPrompt": "Coursework verified: check box to confirm you have a valid driver's license"},
    },
    {
        "id": "CRIT-ARCHY-07B",
        "subfield": "ARCHY",
        "alt_group": "ALT-ARCHY-372",
        "alt_order": 2,
        "prompt": "Expertise in archaeological field mapping techniques through other field experience (subject to instructor evaluation) and a valid driver's license",
        "satisfies": ["ARCHY 372/373"],
        "relevant": [],
        "match_rule": {"kind": "SELF_REPORT", "reason": "non_transcript"},
    },
    {
        "id": "CRIT-ARCHY-08A",
        "subfield": "ARCHY",
        "alt_group": "ALT-ARCHY-484",
        "alt_order": 1,
        "prompt": "ARCHY 484 or an advanced GIS course (particularly using ArcGIS Pro) completed, or",
        "satisfies": ["ARCHY 484"],
        "relevant": [],
        "match_rule": {"kind": "ANY_OF", "prefillMode": "AUTO_CHECK", "courses": ["ARCHY 484"], "minCount": 1},
    },
    {
        "id": "CRIT-ARCHY-08B",
        "subfield": "ARCHY",
        "alt_group": "ALT-ARCHY-484",
        "alt_order": 2,
        "prompt": "Equivalent GIS competency through coursework or work experience (in consultation with the instructor)",
        "satisfies": ["ARCHY 484"],
        "relevant": [],
        "match_rule": {"kind": "SELF_REPORT", "reason": "non_transcript"},
    },
    {
        "id": "CRIT-ARCHY-09",
        "subfield": "ARCHY",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "ARCHY 485/491 or an equivalent paleoethnobotany course at another university completed",
        "satisfies": ["ARCHY 485/491"],
        "relevant": [],
        "match_rule": {"kind": "ANY_OF", "prefillMode": "AUTO_CHECK", "courses": ["ARCHY 485", "ARCHY 491"], "minCount": 1},
    },
    {
        "id": "CRIT-ARCHY-10",
        "subfield": "ARCHY",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "ARCHY 482 and ARCHY 486 completed",
        "satisfies": ["ARCHY 486"],
        "relevant": [],
        "match_rule": {"kind": "ALL_OF", "prefillMode": "AUTO_CHECK", "courses": ["ARCHY 482", "ARCHY 486"]},
    },
    {
        "id": "CRIT-ARCHY-11",
        "subfield": "ARCHY",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "ARCHY 483 and ARCHY 488 completed",
        "satisfies": ["ARCHY 488"],
        "relevant": [],
        "match_rule": {"kind": "ALL_OF", "prefillMode": "AUTO_CHECK", "courses": ["ARCHY 483", "ARCHY 488"]},
    },

    # ===================== BIO A (17 courses) =====================
    {
        "id": "CRIT-BIOA-01",
        "subfield": "BIO A",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "Coursework in human behavioral evolution at the 400-level or higher completed",
        "satisfies": ["BIO A 100"],
        "relevant": ["BIO A 208"],
        "match_rule": {"kind": "SELF_REPORT", "reason": "topic_or_syllabus_dependent"},
    },
    {
        "id": "CRIT-BIOA-02",
        "subfield": "BIO A",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "BIOST 511 (or equivalent statistical coursework) completed, and available to begin TA responsibilities before classes start",
        "satisfies": ["BIO A 101", "BIO A 348", "BIO A 369"],
        "relevant": [],
        "match_rule": {"kind": "ANY_OF", "prefillMode": "SUGGEST_CONFIRM", "courses": ["BIOST 511"], "minCount": 1, "confirmPrompt": "BIOST 511 verified: check box to confirm you are available to begin TA responsibilities before classes start"},
    },
    {
        "id": "CRIT-BIOA-03A",
        "subfield": "BIO A",
        "alt_group": "ALT-BIOA-201",
        "alt_order": 1,
        "prompt": "Two upper-level (400/500) courses in Biological Anthropology or BIO A 502 completed, or",
        "satisfies": ["BIO A 201"],
        "relevant": [],
        "match_rule": {
            "kind": "ANY_RULE",
            "prefillMode": "AUTO_CHECK",
            "rules": [
                {"kind": "ANY_OF", "courses": ["BIO A 502"], "minCount": 1},
                {"kind": "PREFIX_LEVEL", "prefixes": ["BIO A"], "minLevel": 400, "maxLevel": 599, "excludeNumbers": [499, 600, 700, 800], "minCount": 2},
            ],
        },
    },
    {
        "id": "CRIT-BIOA-03B",
        "subfield": "BIO A",
        "alt_group": "ALT-BIOA-201",
        "alt_order": 2,
        "prompt": "Preference also given to individuals who have previously held a TA appointment for BIO A 201",
        "satisfies": ["BIO A 201"],
        "relevant": [],
        "match_rule": {"kind": "PRIOR_TA", "prefillMode": "AUTO_CHECK", "priorTaCourses": ["BIO A 201"]},
    },
    {
        "id": "CRIT-BIOA-04",
        "subfield": "BIO A",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "At least two of BIO A 413, 420, 450, 470, 473, 476, 482, 483, 523, or 569 (or equivalent 400/500-level courses in biology, demography, or infectious disease as determined by the instructor) completed",
        "satisfies": ["BIO A 206"],
        "relevant": [],
        "match_rule": {"kind": "ANY_OF", "prefillMode": "AUTO_CHECK", "courses": ["BIO A 413", "BIO A 420", "BIO A 450", "BIO A 470", "BIO A 473", "BIO A 476", "BIO A 482", "BIO A 483", "BIO A 523", "BIO A 569"], "minCount": 2},
    },
    {
        "id": "CRIT-BIOA-05",
        "subfield": "BIO A",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "400-level coursework in biological anthropology or psychology addressing behavioral evolution or sexuality completed",
        "satisfies": ["BIO A 208"],
        "relevant": ["BIO A 100"],
        "match_rule": {"kind": "SELF_REPORT", "reason": "topic_or_syllabus_dependent"},
    },
    {
        "id": "CRIT-BIOA-06",
        "subfield": "BIO A",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "Undergraduate or graduate coursework in biological or evolutionary anthropology, feminist perspectives of human biology, medical anthropology, public health, behavioral ecology, biodemography, life history, or health and behavior completed",
        "satisfies": ["BIO A 300"],
        "relevant": ["BIO A 320"],
        "match_rule": {"kind": "PREFIX_LEVEL", "prefillMode": "AUTO_CHECK", "prefixes": ["BIO A"], "minLevel": 100, "maxLevel": 599, "excludeNumbers": [499, 600, 700, 800], "minCount": 1},
    },
    {
        "id": "CRIT-BIOA-07",
        "subfield": "BIO A",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "Undergraduate or graduate coursework in biological, biocultural, or evolutionary anthropology, cross-cultural human biological variation, medical anthropology, public or global health, behavioral ecology, biodemography, life history, or health and behavior completed",
        "satisfies": ["BIO A 320"],
        "relevant": ["BIO A 300"],
        "match_rule": {"kind": "PREFIX_LEVEL", "prefillMode": "AUTO_CHECK", "prefixes": ["BIO A"], "minLevel": 100, "maxLevel": 599, "excludeNumbers": [499, 600, 700, 800], "minCount": 1},
    },
    {
        "id": "CRIT-BIOA-08",
        "subfield": "BIO A",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "Experience in evolutionary theory applied to human/hominin morphology or movement profiles and analysis skills (such as Excel, Stata, AutoCAD, HyperWorks, AnyBody, OpenSim, or equivalent)",
        "satisfies": ["BIO A 344/544"],
        "relevant": [],
        "match_rule": {"kind": "SELF_REPORT", "reason": "non_transcript"},
    },
    {
        "id": "CRIT-BIOA-09",
        "subfield": "BIO A",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "Course experience in evolutionary theory applied to human behavior and health (BIO A 473 or equivalent)",
        "satisfies": ["BIO A 351", "BIO A 355"],
        "relevant": [],
        "match_rule": {"kind": "ANY_OF", "prefillMode": "AUTO_CHECK", "courses": ["BIO A 473"], "minCount": 1},
    },
    {
        "id": "CRIT-BIOA-10",
        "subfield": "BIO A",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "BIO A 521/522 (or equivalent as determined by the instructor) completed; ideally also BIO A 487, BIO A 488, and other courses in human/comparative anatomy or paleoanthropology",
        "satisfies": ["BIO A 388", "BIO A 389"],
        "relevant": ["BIO A 487"],
        "match_rule": {"kind": "ANY_OF", "prefillMode": "AUTO_CHECK", "courses": ["BIO A 521", "BIO A 522"], "minCount": 1},
    },
    {
        "id": "CRIT-BIOA-11",
        "subfield": "BIO A",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "BIO A 455 or equivalent wet-lab course completed",
        "satisfies": ["BIO A 455"],
        "relevant": [],
        "match_rule": {"kind": "ANY_OF", "prefillMode": "AUTO_CHECK", "courses": ["BIO A 455"], "minCount": 1},
    },
    {
        "id": "CRIT-BIOA-12A",
        "subfield": "BIO A",
        "alt_group": "ALT-BIOA-459",
        "alt_order": 1,
        "prompt": "BIO A 459/559 completed with a grade of at least 3.5, or",
        "satisfies": ["BIO A 459"],
        "relevant": [],
        "match_rule": {"kind": "ANY_OF", "prefillMode": "AUTO_CHECK", "courses": ["BIO A 459", "BIO A 559"], "minCount": 1, "minGrade": 3.5},
    },
    {
        "id": "CRIT-BIOA-12B",
        "subfield": "BIO A",
        "alt_group": "ALT-BIOA-459",
        "alt_order": 2,
        "prompt": "Equivalent experience in human molecular genetics laboratory techniques (evaluated by the instructor)",
        "satisfies": ["BIO A 459"],
        "relevant": [],
        "match_rule": {"kind": "SELF_REPORT", "reason": "non_transcript"},
    },
    {
        "id": "CRIT-BIOA-13",
        "subfield": "BIO A",
        "alt_group": "",
        "alt_order": 0,
        "prompt": "BIO A 487 (or equivalent osteology/human anatomy courses as determined by the instructor) completed; BIO A 521/522 or BIO A 488 also helpful",
        "satisfies": ["BIO A 487"],
        "relevant": ["BIO A 388", "BIO A 389"],
        "match_rule": {"kind": "ANY_OF", "prefillMode": "AUTO_CHECK", "courses": ["BIO A 487"], "minCount": 1},
    },
]


def lowest_course_number(codes: list[str]) -> int:
    nums = []
    for c in codes:
        for m in re.findall(r"\d{3}", c):
            nums.append(int(m))
    return min(nums) if nums else 9999


def render_display_label(item: dict[str, Any]) -> str:
    clauses = []
    if item["satisfies"]:
        clauses.append(f"satisfies requirements of {', '.join(item['satisfies'])}")
    if item["relevant"]:
        clauses.append(f"relevant to requirements of {', '.join(item['relevant'])}")
    suffix = f" ({', '.join(clauses)})" if clauses else ""
    prompt = item["prompt"]
    # Keep trailing ", or" after the parenthetical to match Google Form convention
    if prompt.endswith(", or"):
        return f"{prompt[:-4]}{suffix}, or"
    return f"{prompt}{suffix}"


def main() -> None:
    base_dir = Path(__file__).resolve().parent.parent
    data_dir = base_dir / "data"
    parsed = json.loads((data_dir / "ase_2027_28_parsed.json").read_text(encoding="utf-8"))

    # 1. Clean and write Courses.csv
    courses_clean: list[dict[str, Any]] = []
    parsed_codes: set[str] = set()
    for c in parsed["courses"]:
        code = CODE_CLEAN_MAP.get(c["course_code"], c["course_code"])
        title = c["title"] or TOC_TITLE_FALLBACKS.get(code, "")
        parsed_codes.add(code)
        courses_clean.append({
            "Course_Code": code,
            "Subfield": c["subfield"],
            "Title": title,
            "Quarters_Offered": c["quarters_detected"],
            "Summer_Only": "TRUE" if c["summer_only"] else "FALSE",
            "Job_Description": c["job_description"],
            "Raw_Course_Eligibility": c["raw_course_eligibility"] or (
                f"As for {c['cross_reference_course']}" if c.get("cross_reference_course") else ""
            ),
            "Other_Criteria": " | ".join(c["other_criteria"]),
            "Lead_Instructors": "",
            "Active": "TRUE",
            "Cycle_ID": "2027-28",
        })

    # Verify 100% coverage of all 40 courses in CRITERIA_SEED
    mapped_satisfies: set[str] = set()
    for cr in CRITERIA_SEED:
        mapped_satisfies.update(cr["satisfies"])

    missing_from_criteria = sorted(parsed_codes - mapped_satisfies)
    extra_in_criteria = sorted(mapped_satisfies - parsed_codes)
    if missing_from_criteria or extra_in_criteria:
        raise ValueError(
            f"Course coverage mismatch! Missing: {missing_from_criteria}, Extra: {extra_in_criteria}"
        )

    # Sort criteria within each subfield numerically by lowest SATISFIES course number
    subfield_order = {"ANTH": 1, "ARCHY": 2, "BIO A": 3}
    sorted_criteria = sorted(
        CRITERIA_SEED,
        key=lambda x: (
            subfield_order[x["subfield"]],
            lowest_course_number(x["satisfies"]),
            x["alt_group"] or x["id"],
            x["alt_order"],
            x["id"],
        ),
    )

    # Write Courses.csv
    courses_csv = data_dir / "seed_Courses.csv"
    with courses_csv.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(courses_clean[0].keys()))
        writer.writeheader()
        writer.writerows(courses_clean)

    # Write Criteria_Catalog.csv & Course_Criteria_Map.csv
    catalog_csv = data_dir / "seed_Criteria_Catalog.csv"
    map_csv = data_dir / "seed_Course_Criteria_Map.csv"
    with catalog_csv.open("w", newline="", encoding="utf-8") as f_cat, map_csv.open("w", newline="", encoding="utf-8") as f_map:
        cat_writer = csv.writer(f_cat)
        cat_writer.writerow(["Criterion_ID", "Subfield", "Sort_Order", "Alt_Group_ID", "Alt_Order", "Prompt_Text", "Rendered_Label", "Active", "Match_Rule_JSON"])
        map_writer = csv.writer(f_map)
        map_writer.writerow(["Criterion_ID", "Course_Code", "Strength"])

        sub_counters = {"ANTH": 0, "ARCHY": 0, "BIO A": 0}
        for cr in sorted_criteria:
            sub_counters[cr["subfield"]] += 1
            cat_writer.writerow([
                cr["id"],
                cr["subfield"],
                sub_counters[cr["subfield"]],
                cr["alt_group"],
                cr["alt_order"],
                cr["prompt"],
                render_display_label(cr),
                "TRUE",
                json.dumps(cr["match_rule"], separators=(",", ":")),
            ])
            for code in cr["satisfies"]:
                map_writer.writerow([cr["id"], code, "SATISFIES"])
            for code in cr["relevant"]:
                map_writer.writerow([cr["id"], code, "RELEVANT"])

    # Write human-readable Markdown review file
    md_lines = [
        "# 2027-28 Standardized Eligibility Criteria (For GPC Review)",
        "",
        f"Derived from `2027-28 ASE Document.docx` ({len(courses_clean)} Part II courses, 0 Summer-only courses excluded, {len(sorted_criteria)} standardized criteria rows across 3 subfields).",
        "",
    ]
    for sub in ("ANTH", "ARCHY", "BIO A"):
        sub_items = [x for x in sorted_criteria if x["subfield"] == sub]
        md_lines.append(f"## {sub} ({len(sub_items)} criteria)")
        md_lines.append("")
        for idx, cr in enumerate(sub_items, 1):
            md_lines.append(f"{idx}. `{cr['id']}`: {render_display_label(cr)}")
        md_lines.append("")

    review_md = data_dir / "ASE_2027_28_Criteria_Review.md"
    review_md.write_text("\n".join(md_lines), encoding="utf-8")

    # Write combined JSON seed bundle for Apps Script import
    seed_bundle = {
        "cycle_id": "2027-28",
        "source_file": parsed["source_file"],
        "courses": courses_clean,
        "criteria_catalog": [
            {
                "Criterion_ID": cr["id"],
                "Subfield": cr["subfield"],
                "Alt_Group_ID": cr["alt_group"],
                "Alt_Order": cr["alt_order"],
                "Prompt_Text": cr["prompt"],
                "Rendered_Label": render_display_label(cr),
                "Active": True,
                "Match_Rule_JSON": json.dumps(cr["match_rule"], separators=(",", ":")),
            }
            for cr in sorted_criteria
        ],
        "course_criteria_map": [
            {"Criterion_ID": cr["id"], "Course_Code": code, "Strength": strength}
            for cr in sorted_criteria
            for strength, codes in (("SATISFIES", cr["satisfies"]), ("RELEVANT", cr["relevant"]))
            for code in codes
        ],
        "revision_log": parsed["revision_log"],
    }
    (data_dir / "seed_2027_28_bundle.json").write_text(
        json.dumps(seed_bundle, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    print(f"Verified 100% coverage of all {len(parsed_codes)} Part II courses.")
    print(f"Wrote {courses_csv.name}, {catalog_csv.name}, {map_csv.name}, {review_md.name}, seed_2027_28_bundle.json")


if __name__ == "__main__":
    main()
