/**
 * Test helper: make source-text assertions independent of line endings.
 *
 * On Windows with core.autocrlf=true, git checks files out with CRLF, while editors and
 * tools write LF. Suites that look for multi-line tokens (for example
 * "closeSetActiveCycleModal();\n        loadDashboard(activeNow);") then pass or fail
 * depending on which program last wrote the file.
 *
 * Requiring this file once at the top of a suite makes every text read through
 * fs.readFileSync return LF line endings. Binary (Buffer) reads are left untouched.
 */
const fs = require('fs');

if (!fs.__eolNormalized) {
  const originalReadFileSync = fs.readFileSync;
  fs.readFileSync = function () {
    const out = originalReadFileSync.apply(fs, arguments);
    return typeof out === 'string' ? out.replace(/\r\n/g, '\n') : out;
  };
  fs.__eolNormalized = true;
}
