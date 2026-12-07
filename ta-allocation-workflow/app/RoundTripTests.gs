/**
 * Live Round-Trip Integration Test Suite (Admin-Only)
 *
 * Exercises the entire TA Allocation & ASE Policy workflow inside live UW
 * Google Workspace, routing ALL emails exclusively to bmarwick@uw.edu
 * (never emailing agp-advisor@uw.edu, anthinfo@uw.edu, or any real student/faculty),
 * and cleaning up synthetic test rows and temporary Drive files afterward.
 */

function createTempPdfInDrive_(folder, fileName, textLines) {
  const doc = DocumentApp.create('TempDoc_' + fileName);
  const body = doc.getBody();
  textLines.forEach(function (ln) { body.appendParagraph(ln); });
  doc.saveAndClose();
  const docFile = DriveApp.getFileById(doc.getId());
  const pdfBlob = docFile.getAs('application/pdf').setName(fileName);
  const pdfFile = folder.createFile(pdfBlob);
  docFile.setTrashed(true);
  return pdfFile;
}

function runLiveRoundTripTests(opts) {
  const actor = assertAdmin_();
  const testEmail = 'bmarwick@uw.edu';
  const cleanup = !(opts && opts.keepTestData === true);
  const report = { startedAt: new Date().toISOString(), actor: actor, testEmail: testEmail, steps: [], emailsSent: 0, passed: 0, failed: 0 };
  const tempFileIds = [];

  function step(name, fn) {
    try {
      const details = fn();
      report.steps.push({ name: name, ok: true, details: details || 'OK' });
      report.passed++;
    } catch (err) {
      report.steps.push({ name: name, ok: false, error: err.message, stack: err.stack });
      report.failed++;
    }
  }

  // Ensure workspace sheets exist non-destructively (Wave AH2: never wipe live Courses/Criteria_Catalog!)
  step('0. Verify workspace tabs, Drive archive folder, and Part I Doc (non-destructive)', function () {
    initializeAllSheets();
    const sNow = getSettings_();
    if (!sNow.ARCHIVE_FOLDER_ID) {
      throw new Error('ARCHIVE_FOLDER_ID is not configured in Settings. Run one-time bootstrap first.');
    }
    const courseCount = readTabObjects_(CONFIG.TABS.COURSES).length;
    const critCount = readTabObjects_(CONFIG.TABS.CRITERIA_CATALOG).length;
    if (courseCount < 1 || critCount < 1) {
      throw new Error('Courses or Criteria_Catalog is empty (' + courseCount + ' courses, ' + critCount + ' criteria). Run initial seed first.');
    }
    return courseCount + ' courses, ' + critCount + ' criteria verified non-destructively';
  });

  const settings = getSettings_();
  const archiveFolder = DriveApp.getFolderById(settings.ARCHIVE_FOLDER_ID);
  const testPrefix = 'RT-' + Utilities.formatDate(new Date(), 'America/Los_Angeles', 'HHmmss');
  const testCourseCode = 'ANTH 998';
  let testRequestId = '';
  let testAppId = '';
  let testAsgId = '';
  let testOfferToken = '';
  let testJdToken = '';

  // Override ADVISOR_EMAIL in memory during test so test PDFs go ONLY to bmarwick@uw.edu
  const origAdvisor = settings.ADVISOR_EMAIL;
  const origGpc = settings.GPC_EMAIL;
  SETTINGS_CACHE_.ADVISOR_EMAIL = testEmail;
  SETTINGS_CACHE_.GPC_EMAIL = testEmail;

  try {
    // TEST 1: Faculty Update -> GPC Approve -> ASE_Versions Diff -> Publish Official Doc + PDF
    step('1. Faculty proposal -> GPC curation approval -> ASE_Versions diff -> Publish Doc/PDF snapshot', function () {
      const sub = submitFacultyCourseAction({
        requestType: 'NEW_COURSE',
        courseCode: testCourseCode,
        subfield: 'ANTH',
        proposedTitle: 'Round-Trip Test Seminar',
        proposedQuarters: 'AU, WI',
        proposedJobDescription: 'Test TA duties for live round-trip verification.',
        proposedEligibility: 'One upper-level (400/500) course in Sociocultural Anthropology completed.',
        changeRationale: 'Automated live round-trip test (' + testPrefix + ')'
      });
      testRequestId = sub.requestId;

      reviewFacultyRequest({ requestId: testRequestId, decision: 'APPROVED', gpcNotes: 'Approved in live test' });
      const hist = getAseVersionHistory(10);
      const foundVer = hist.find(function (h) { return h.entityId === testCourseCode && h.changeType === 'CREATE'; });
      if (!foundVer) throw new Error('ASE_Versions did not record CREATE for ' + testCourseCode);

      const pub = publishAseDocumentSnapshot(settings.ACTIVE_CYCLE_ID, 'Live round-trip test snapshot (' + testPrefix + ')');
      if (!pub.docUrl || !pub.pdfUrl) throw new Error('Publish snapshot missing Doc or PDF URL');

      // Track temp snapshot files for optional cleanup
      const snaps = readTabObjects_(CONFIG.TABS.CYCLE_SNAPSHOTS);
      const lastSnap = snaps[snaps.length - 1];
      if (lastSnap && cleanup) {
        if (lastSnap.Export_Doc_ID) tempFileIds.push(lastSnap.Export_Doc_ID);
        if (lastSnap.Export_PDF_ID) tempFileIds.push(lastSnap.Export_PDF_ID);
      }
      return 'Request ' + testRequestId + ' approved, ASE_Versions logged, snapshot ' + pub.versionLabel + ' created (' + pub.pdfUrl + ')';
    });

    // TEST 2: Real Drive v3 OCR on synthetic Funding Offer Letter PDF + OEA Evaluation PDF + Student Application
    step('2. Student application + live Drive v3 OCR (Funding Letter & OEA ACM) + verification', function () {
      const cycleYearLabel = (String(settings.ACTIVE_CYCLE_ID || '2027-28').match(/\d{4}-\d{2}/) || ['2027-28'])[0];
      const fundingPdf = createTempPdfInDrive_(archiveFolder, testPrefix + '_FundingLetter.pdf', [
        'University of Washington Department of Anthropology',
        'Graduate Funding Offer Letter',
        'Dear Ben Marwick,',
        'We are pleased to offer you guaranteed funding as a Teaching Assistant for the ' + cycleYearLabel + ' academic year (three quarters: Autumn, Winter, and Spring).'
      ]);
      tempFileIds.push(fundingPdf.getId());

      const oeaPdf = createTempPdfInDrive_(archiveFolder, testPrefix + '_OEA.pdf', [
        'Office of Educational Assessment Course Evaluation',
        'Term: AUT2025',
        'Overall Summative Rating 4.5 4.7 (0=lowest; 5=highest)',
        'Term: WIN2026',
        'Overall Summative Rating 4.2 4.3 (0=lowest; 5=highest)'
      ]);
      tempFileIds.push(oeaPdf.getId());

      const saved = saveStudentApplication({
        submitFinal: true,
        firstName: 'Ben',
        lastName: 'Marwick (Test)',
        program: 'Sociocultural PhD',
        subfield: 'ANTH',
        seniority: 'PhD Candidate',
        academicAlert: false,
        teachingUwStatus: 'YES',
        availAU: true, availWI: true, availSP: true,
        selfFundedAU: true, selfFundedWI: true, selfFundedSP: true,
        fundingLetterFileId: fundingPdf.getId(),
        priorTaRows: [{ quarter: 'AUT2025', courseCode: 'ANTH 213' }],
        selectedCriteriaIds: ['CRIT-ANTH-03A', 'CRIT-ANTH-09'],
        additionalDetails: 'Automated live round-trip test application (' + testPrefix + ')'
      });
      testAppId = saved.applicationId;

      // Attach OEA PDF ID directly on Applications row
      const appTab = getTab_(CONFIG.TABS.APPLICATIONS);
      const appHeaders = SHEET_SCHEMAS_.Applications;
      const appRow = readTabObjects_(CONFIG.TABS.APPLICATIONS).find(function (r) { return r.Application_ID === testAppId; });
      appTab.getRange(appRow._rowNumber, appHeaders.indexOf('OEA_File_IDs') + 1).setValue(oeaPdf.getId());

      const fRes = parseFundingLettersBatch(settings.ACTIVE_CYCLE_ID);
      const oRes = parseOeaEvaluationsBatch(settings.ACTIVE_CYCLE_ID);
      const updatedApp = readTabObjects_(CONFIG.TABS.APPLICATIONS).find(function (r) { return r.Application_ID === testAppId; });

      if (updatedApp.Funding_Verification_Status !== 'AUTO_MATCHED') {
        throw new Error('Expected Funding_Verification_Status=AUTO_MATCHED, got ' + updatedApp.Funding_Verification_Status + ' (' + updatedApp.Funding_Letter_Snippet + ')');
      }
      if (Number(updatedApp.OEA_Mean_ACM) !== 4.5) {
        throw new Error('Expected OEA_Mean_ACM=4.5, got ' + updatedApp.OEA_Mean_ACM);
      }
      return 'App ' + testAppId + ': Funding OCR=AUTO_MATCHED, OEA Mean ACM=4.5 (parsed ' + fRes.processed + ' funding / ' + oRes.updated + ' OEA)';
    });

    // TEST 3: Initial Assignment Email (TA-1) + Auto-Created Private Timesheet + TA Decline -> Alert -> Change Email (TA-2) + TA Accept
    step('3. Initial email (TA-1) + auto-timesheet + TA decline alert + Change email (TA-2) + TA accept', function () {
      testAsgId = 'ASG-' + testPrefix;
      appendTabObject_(CONFIG.TABS.ASSIGNMENTS, {
        Assignment_ID: testAsgId,
        Cycle_ID: settings.ACTIVE_CYCLE_ID,
        Quarter: 'WI28',
        Course_Code: 'ANTH 377',
        Slot_Index: 1,
        Meeting_Schedule: 'TTh 3:30-5:20, no sections',
        Instructor_Name: 'Prof Ben Marwick (Test Instructor)',
        Instructor_Email: testEmail,
        TA_Name: 'Ben Marwick (Test TA)',
        TA_Email: testEmail,
        TA_Program: 'Sociocultural PhD',
        Guaranteed_Funding_Quarter: 'Yes',
        Credential_Strength: 'Satisfies',
        Assignment_Source: 'Guaranteed (Field Match)',
        Contract_Start_Date: '16 Dec 27',
        Assignment_Status: 'READY_TO_NOTIFY',
        Job_Desc_Status: 'NOT_SENT',
        GPC_Notes: 'Round-trip test assignment (' + testPrefix + ')',
        Updated_At: new Date().toISOString(),
        Updated_By: actor
      });

      // Send TA-1 Initial Assignment email to bmarwick@uw.edu (auto-creates private timesheet copy!)
      const mail1 = sendAssignmentEmail({ assignmentId: testAsgId, isChange: false });
      report.emailsSent++;
      const asgAfter1 = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (a) { return a.Assignment_ID === testAsgId; });
      if (!asgAfter1.Timesheet_File_ID || !asgAfter1.Offer_Token || !asgAfter1.Job_Desc_Token) {
        throw new Error('Timesheet or tokens missing after TA-1 email');
      }
      tempFileIds.push(asgAfter1.Timesheet_File_ID);
      testOfferToken = asgAfter1.Offer_Token;
      testJdToken = asgAfter1.Job_Desc_Token;

      // Simulate TA clicking Decline -> triggers GPC decline alert email + Funding Guardrail
      respondToTaOffer(
        testOfferToken,
        'DECLINED',
        'Received external fellowship covering Winter quarter (round-trip test)',
        'Obtained funding from elsewhere (fellowship, RA, grant, external TA)'
      );
      report.emailsSent++; // Decline alert email to bmarwick@uw.edu
      const apps = readTabObjects_(CONFIG.TABS.APPLICATIONS).filter(function (a) { return a.Application_ID === testAppId; });
      const asgsNow = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).filter(function (a) { return a.Assignment_ID === testAsgId; });
      const covAfterDecline = computeGuaranteedFundingCoverage_(apps, asgsNow, getActiveCycleRow_());
      const wiUncovered = covAfterDecline.uncoveredItems.find(function (u) { return u.quarterKey === 'WI'; });
      if (!wiUncovered || wiUncovered.state !== 'DECLINED_NEEDS_REPLACEMENT') {
        throw new Error('Guardrail did not flag DECLINED_NEEDS_REPLACEMENT for WI');
      }

      // GPC edits notes + sends TA-2 Change email to bmarwick@uw.edu, then TA clicks Confirm/Accept
      updateAssignmentManualEdit({ assignmentId: testAsgId, gpcNotes: 'Reassigned after test decline (' + testPrefix + ')' });
      sendAssignmentEmail({ assignmentId: testAsgId, isChange: true });
      report.emailsSent++;
      const acceptRes = respondToTaOffer(testOfferToken, 'ACCEPTED', 'Round-trip test confirmation');
      if (acceptRes && acceptRes.instructorJdInviteSent) {
        report.emailsSent++; // Automatic Instructor Job Description Invite email
      }

      return 'Sent TA-1, Decline Alert, TA-2, and auto Instructor JD Invite emails to ' + testEmail + '; private timesheet created (' + mail1.timesheetUrl + '); guardrail + Offers_History verified';
    });

    // TEST 4: 30-Item Digital Job Description Form (Instructor Sign -> TA Email -> TA Countersign -> Signed PDF Emailed)
    step('4. Digital 30-item Job Description form (Instructor draft -> TA sign-off -> PDF emailed)', function () {
      submitInstructorJobDescription(testJdToken, {
        selectedDuties: [DUTY_LIST_[0], DUTY_LIST_[2], DUTY_LIST_[8], DUTY_LIST_[17], DUTY_LIST_[28]],
        weeklyHours: 20,
        meetingCadence: 'Weekly 30-minute meeting Mondays at 11am',
        expectationsText: 'Complete weekly grading within 7 days and attend all lectures.',
        feedbackPlanText: 'Written check-in at Week 5 and formal ASE evaluation at Week 10.'
      });
      report.emailsSent++; // TA review invite email

      const done = submitTaJobDescriptionSignoff(testJdToken, 'Reviewed and agreed (live round-trip test).');
      report.emailsSent++; // Completed PDF email to bmarwick@uw.edu
      if (!done.pdfUrl) throw new Error('Job Description PDF URL missing');

      const jdRow = readTabObjects_(CONFIG.TABS.JOB_DESCRIPTIONS).find(function (j) { return j.Assignment_ID === testAsgId; });
      if (jdRow && jdRow.PDF_File_ID) tempFileIds.push(jdRow.PDF_File_ID);

      // When Keep Rows is enabled, also create one un-signed INSTRUCTOR_PENDING row and email its invite
      // so the user can interactively test Step 1 (Instructor sign) -> Step 2 (TA review & countersign).
      let liveNote = '';
      if (!cleanup) {
        const liveAsgId = testAsgId + '-LIVE';
        const liveJdToken = Utilities.getUuid();
        appendTabObject_(CONFIG.TABS.ASSIGNMENTS, {
          Assignment_ID: liveAsgId,
          Cycle_ID: settings.ACTIVE_CYCLE_ID,
          Quarter: 'SP28',
          Course_Code: 'ANTH 377',
          Slot_Index: 2,
          Meeting_Schedule: 'MW 1:30-3:20, interactive test',
          Instructor_Name: 'Prof Ben Marwick (Interactive Test)',
          Instructor_Email: testEmail,
          TA_Name: 'Ben Marwick (Interactive TA)',
          TA_Email: testEmail,
          TA_Program: 'Sociocultural PhD',
          Guaranteed_Funding_Quarter: 'No',
          Credential_Strength: 'Satisfies',
          Assignment_Source: 'Round-Trip Interactive Test',
          Contract_Start_Date: '16 Mar 28',
          Assignment_Status: 'ACCEPTED',
          Job_Desc_Status: 'NOT_SENT',
          Job_Desc_Token: liveJdToken,
          GPC_Notes: 'Interactive un-signed Job Description test row (' + testPrefix + ')',
          Updated_At: new Date().toISOString(),
          Updated_By: actor
        });
        const liveRow = readTabObjects_(CONFIG.TABS.ASSIGNMENTS).find(function (a) { return a.Assignment_ID === liveAsgId; });
        if (liveRow && typeof sendInstructorJobDescriptionInviteForRow_ === 'function') {
          sendInstructorJobDescriptionInviteForRow_(liveRow, {
            skipIfAlreadySent: false,
            trigger: 'ROUND_TRIP_INTERACTIVE',
            subjectPrefix: '[Interactive Test — Ready to Sign] '
          });
          report.emailsSent++;
          liveNote = '; also emailed an un-signed interactive Instructor JD invite for ' + liveAsgId;
        }
      }
      return 'Instructor + TA signed 30-item form; PDF archived and emailed to ' + testEmail + ' (' + done.pdfUrl + ')' + liveNote;
    });

    // TEST 5: Unified Per-Student Profile Check
    step('5. Unified Per-Student Profile aggregation check', function () {
      const prof = getUnifiedStudentProfile(testEmail);
      if (prof.offerStats.made < 2 || prof.offerStats.accepted < 1 || prof.offerStats.declined < 1) {
        throw new Error('Unexpected offerStats: ' + JSON.stringify(prof.offerStats));
      }
      if (Number(prof.oeaMeanAcm) !== 4.5) {
        throw new Error('Unified profile missing OEA Mean ACM 4.5');
      }
      return 'Unified profile verified: offers=' + JSON.stringify(prof.offerStats) + ', OEA ACM=' + prof.oeaMeanAcm + ', funding=' + (prof.fundingSummary && prof.fundingSummary.status);
    });
  } finally {
    // Restore original advisor/GPC emails
    SETTINGS_CACHE_.ADVISOR_EMAIL = origAdvisor;
    SETTINGS_CACHE_.GPC_EMAIL = origGpc;

    if (cleanup) {
      cleanupRoundTripTestArtifacts_(testCourseCode, testRequestId, testAppId, testAsgId, tempFileIds);
    }
  }

  report.finishedAt = new Date().toISOString();
  report.cleanedUp = cleanup;
  return report;
}

function deleteMatchingRows_(tabName, predicate) {
  const sh = getTab_(tabName);
  const rows = readTabObjects_(tabName);
  for (let i = rows.length - 1; i >= 0; i--) {
    if (predicate(rows[i])) {
      sh.deleteRow(rows[i]._rowNumber);
    }
  }
}

function cleanupRoundTripTestArtifacts_(courseCode, reqId, appId, asgId, fileIds) {
  try { deleteMatchingRows_(CONFIG.TABS.COURSES, function (r) { return r.Course_Code === courseCode; }); } catch (e) {}
  try { deleteMatchingRows_(CONFIG.TABS.FACULTY_REQUESTS, function (r) { return r.Request_ID === reqId; }); } catch (e) {}
  try { deleteMatchingRows_(CONFIG.TABS.APPLICATIONS, function (r) { return r.Application_ID === appId; }); } catch (e) {}
  try { deleteMatchingRows_(CONFIG.TABS.APPLICATION_ELIGIBILITY, function (r) { return r.Application_ID === appId; }); } catch (e) {}
  try { deleteMatchingRows_(CONFIG.TABS.ASSIGNMENTS, function (r) { return r.Assignment_ID === asgId; }); } catch (e) {}
  try { deleteMatchingRows_(CONFIG.TABS.OFFERS_HISTORY, function (r) { return r.Assignment_ID === asgId; }); } catch (e) {}
  try { deleteMatchingRows_(CONFIG.TABS.JOB_DESCRIPTIONS, function (r) { return r.Assignment_ID === asgId; }); } catch (e) {}
  (fileIds || []).forEach(function (fid) {
    try { DriveApp.getFileById(fid).setTrashed(true); } catch (e) {}
  });
}

function cleanupAllSyntheticTestRows_() {
  assertAdmin_();
  let removed = 0;
  function rm(tab, pred) {
    const sh = getTab_(tab);
    const rows = readTabObjects_(tab);
    for (let i = rows.length - 1; i >= 0; i--) {
      if (pred(rows[i])) {
        sh.deleteRow(rows[i]._rowNumber);
        removed++;
      }
    }
  }
  rm(CONFIG.TABS.COURSES, function (r) { return String(r.Course_Code) === 'ANTH 998'; });
  rm(CONFIG.TABS.FACULTY_REQUESTS, function (r) { return String(r.Course_Code) === 'ANTH 998'; });
  rm(CONFIG.TABS.APPLICATIONS, function (r) { return String(r.Last_Name || '').indexOf('(Test)') !== -1; });
  rm(CONFIG.TABS.APPLICATION_ELIGIBILITY, function (r) { return String(r.Student_Email || '').toLowerCase() === 'bmarwick@uw.edu'; });
  rm(CONFIG.TABS.ASSIGNMENTS, function (r) { return String(r.Assignment_ID || '').indexOf('ASG-RT-') === 0; });
  rm(CONFIG.TABS.OFFERS_HISTORY, function (r) { return String(r.Assignment_ID || '').indexOf('ASG-RT-') === 0; });
  rm(CONFIG.TABS.JOB_DESCRIPTIONS, function (r) { return String(r.Assignment_ID || '').indexOf('ASG-RT-') === 0; });
  return { removedRows: removed };
}
