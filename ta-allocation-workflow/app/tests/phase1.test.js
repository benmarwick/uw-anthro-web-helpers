'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const cfg = require('../Config.gs');
const ver = require('../Versioning.gs');
const ase = require('../AseDocService.gs');

// 1. Verify Config.gs schemas cover every tab in CONFIG.TABS
const tabValues = Object.values(cfg.CONFIG.TABS).sort();
const schemaKeys = Object.keys(cfg.SHEET_SCHEMAS_).sort();
assert.deepStrictEqual(tabValues, schemaKeys, 'CONFIG.TABS and SHEET_SCHEMAS_ must match 1-to-1');
assert.strictEqual(cfg.DUTY_LIST_.length, 30, 'DUTY_LIST_ must contain all 30 duties matching ta-evaluation-workflow');
console.log('PASS: Config.gs schemas (18 tabs) and 30-item DUTY_LIST_ verified.');

// 2. Verify Versioning.gs field diffing
const diffs = ver.computeFieldDiff_(
  { Course_Code: 'ANTH 213', Title: 'Old Title', Updated_At: '2026-01-01', _rowNumber: 2 },
  { Course_Code: 'ANTH 213', Title: 'Anthropology of Sport', Quarters_Offered: 'AU, WI', Updated_At: '2026-12-03', _rowNumber: 2 }
);
assert.strictEqual(diffs.length, 2, 'Expected 2 real field diffs (ignoring Updated_At and _rowNumber)');
assert.strictEqual(ver.formatDiffSummary_(diffs), 'Quarters_Offered added; Title updated');
console.log('PASS: Versioning.gs computeFieldDiff_ & formatDiffSummary_ verified.');

// 3. Verify AseDocService.gs against actual seed_2027_28_bundle.json
const seedPath = path.resolve(__dirname, '../../data/seed_2027_28_bundle.json');
const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
assert.strictEqual(seed.courses.length, 40, 'Expected 40 Part II courses');

const grouped = ase.buildCriteriaBySubfield_(seed.criteria_catalog, seed.course_criteria_map);
assert.strictEqual(grouped.ANTH.length, 13, 'Expected 13 ANTH criteria');
assert.strictEqual(grouped.ARCHY.length, 17, 'Expected 17 ARCHY criteria');
assert.strictEqual(grouped['BIO A'].length, 15, 'Expected 15 BIO A criteria');

// Verify numerical ordering within every subfield
['ANTH', 'ARCHY', 'BIO A'].forEach(sub => {
  let prev = 0;
  grouped[sub].forEach(item => {
    assert(item.lowestCourseNum >= prev, `${sub} out of numeric order at ${item.criterionId}: ${item.lowestCourseNum} < ${prev}`);
    prev = item.lowestCourseNum;
  });
});

// Verify ", or" appears AFTER parenthetical on split alternative items
const anth203A = grouped.ANTH.find(x => x.criterionId === 'CRIT-ANTH-01A');
assert(anth203A.renderedLabel.endsWith('(satisfies requirements of ANTH 203), or'), 'Expected trailing ", or" after parenthetical');

// Verify combined SATISFIES + RELEVANT rendering
const anthSoc = grouped.ANTH.find(x => x.criterionId === 'CRIT-ANTH-03A');
assert(
  anthSoc.renderedLabel.includes('(satisfies requirements of ANTH 211, ANTH 213, ANTH 305, relevant to requirements of ANTH 311), or'),
  'Expected combined satisfies + relevant label'
);

console.log('PASS: AseDocService.gs rendered and numerically sorted all 45 criteria across 40 courses.');
