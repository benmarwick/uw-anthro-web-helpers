#!/usr/bin/env node
/**
 * Wave AX Part 4: Staging-folder deploy-time HTML/CSS/JS minifier for TA Allocation.
 *
 * Keeps repository source files in `grad-students/ta-allocation-workflow/app/` untouched and readable,
 * while copying the project into a gitignored staging directory (`.clasp-build/`),
 * safely minifying `.html` templates (preserving all Apps Script `<?...?>` scriptlets,
 * string literals, template literals, regex literals, URLs, `<pre>`/`<textarea>`, and
 * JS ASI line breaks), verifying every minified `<script>` compiles cleanly via `vm.Script`,
 * and optionally running `clasp push --force` from the staging folder.
 *
 * Usage:
 *   node grad-students/ta-allocation-workflow/scripts/clasp-push-minified.js           # --dry-run (default)
 *   node grad-students/ta-allocation-workflow/scripts/clasp-push-minified.js --dry-run # build & verify only
 *   node grad-students/ta-allocation-workflow/scripts/clasp-push-minified.js --push    # build, verify & clasp push
 */

'use strict';

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawnSync } = require('child_process');

const DEFAULT_APP_DIR = path.resolve(__dirname, '..', 'app');
const DEFAULT_BUILD_DIR = path.resolve(__dirname, '..', '.clasp-build');

/**
 * Minifies CSS while preserving strings, `calc(...)` spacing around +/-, and placeholders.
 */
function minifyCss(css) {
  let out = '';
  let i = 0;
  const n = css.length;
  while (i < n) {
    const ch = css[i];
    // Preserve single- and double-quoted strings verbatim
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < n) {
        if (css[j] === '\\') { j += 2; continue; }
        if (css[j] === quote) { j++; break; }
        j++;
      }
      out += css.slice(i, j);
      i = j;
      continue;
    }
    // Strip /* ... */ comments
    if (ch === '/' && css[i + 1] === '*') {
      const end = css.indexOf('*/', i + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }
    // Collapse whitespace runs to a single space
    if (/\s/.test(ch)) {
      while (i < n && /\s/.test(css[i])) i++;
      out += ' ';
      continue;
    }
    out += ch;
    i++;
  }
  // Remove spaces around CSS punctuation (never touching + or - so calc(100% - 20px) stays valid!)
  // Re-split around quoted strings so punctuation inside content: "..." is untouched.
  const parts = out.split(/("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g);
  for (let k = 0; k < parts.length; k += 2) {
    parts[k] = parts[k]
      .replace(/\s*([{};,])\s*/g, '$1')
      .replace(/\s*:\s*/g, ':')
      .replace(/;}/g, '}')
      .replace(/\s*>\s*/g, '>');
    // Restore required space in media queries like `and (` or `not (`
    parts[k] = parts[k].replace(/\b(and|or|not)\(/gi, '$1 (');
  }
  return parts.join('').trim();
}

const REGEX_PREV_KEYWORDS = new Set([
  'return', 'case', 'throw', 'in', 'of', 'instanceof', 'typeof',
  'void', 'delete', 'new', 'else', 'do', 'yield', 'await'
]);

const REGEX_PREV_PUNCT = new Set([
  '(', '[', '{', ',', ';', ':', '?', '=', '!', '&', '|', '^', '~',
  '+', '-', '*', '/', '%', '<', '>', '\n'
]);

/**
 * O(N) Lexer-based JS minifier: strips comments, trims indentation, and removes
 * redundant spaces around operators/punctuation while preserving:
 *  - Single/double quoted strings (including URLs like https://...)
 *  - Template literals (including multi-line content & nested ${...} expressions)
 *  - Regex literals (including character classes [...] with / inside)
 *  - Newlines between statements (100% ASI-safe)
 *  - Required spaces between adjacent identifiers/numbers, `a + +b`, `a - -b`, and `/ /`
 */
function minifyJs(src) {
  const n = src.length;
  let i = 0;
  const parts = [];
  let prevToken = '';
  let prevWasKeyword = false;
  let pendingSpace = false;
  let lastChar = '';

  function isIdentChar(c) {
    return c !== '' && /[A-Za-z0-9_$]/.test(c);
  }

  function needsSpaceBetween(prevCh, nextCh) {
    if (!prevCh || !nextCh || prevCh === '\n' || nextCh === '\n') return false;
    if (isIdentChar(prevCh) && isIdentChar(nextCh)) return true;
    if (prevCh === '+' && nextCh === '+') return true;
    if (prevCh === '-' && nextCh === '-') return true;
    if (prevCh === '/' && (nextCh === '/' || nextCh === '*')) return true;
    if (prevToken === 'NUM' && nextCh === '.') return true;
    return false;
  }

  function canStartRegex() {
    if (!prevToken) return true;
    if (prevWasKeyword && REGEX_PREV_KEYWORDS.has(prevToken)) return true;
    return REGEX_PREV_PUNCT.has(prevToken);
  }

  function recordToken(tok, isKw) {
    prevToken = tok;
    prevWasKeyword = Boolean(isKw);
  }

  function emit(text) {
    if (!text) return;
    if (pendingSpace) {
      if (needsSpaceBetween(lastChar, text[0])) {
        parts.push(' ');
      }
      pendingSpace = false;
    }
    parts.push(text);
    lastChar = text[text.length - 1];
  }

  function emitNewline() {
    pendingSpace = false;
    if (parts.length > 0 && lastChar !== '\n') {
      parts.push('\n');
      lastChar = '\n';
    }
  }

  // Scan a template literal starting at the opening backtick `src[start]`.
  function scanTemplateLiteral(start) {
    let j = start + 1;
    let buf = '`';
    while (j < n) {
      const c = src[j];
      if (c === '\\') {
        buf += src.slice(j, j + 2);
        j += 2;
        continue;
      }
      if (c === '`') {
        buf += '`';
        j++;
        break;
      }
      if (c === '$' && src[j + 1] === '{') {
        buf += '${';
        j += 2;
        let depth = 1;
        while (j < n && depth > 0) {
          const ec = src[j];
          if (ec === '"' || ec === "'") {
            const q = ec;
            let k = j + 1;
            while (k < n) {
              if (src[k] === '\\') { k += 2; continue; }
              if (src[k] === q) { k++; break; }
              k++;
            }
            buf += src.slice(j, k);
            j = k;
            continue;
          }
          if (ec === '`') {
            const nested = scanTemplateLiteral(j);
            buf += nested.text;
            j = nested.nextIndex;
            continue;
          }
          if (ec === '/' && src[j + 1] === '/') {
            while (j < n && src[j] !== '\n') j++;
            continue;
          }
          if (ec === '/' && src[j + 1] === '*') {
            const endC = src.indexOf('*/', j + 2);
            j = endC === -1 ? n : endC + 2;
            buf += ' ';
            continue;
          }
          if (ec === '{') depth++;
          else if (ec === '}') depth--;
          buf += ec;
          j++;
        }
        continue;
      }
      buf += c;
      j++;
    }
    return { text: buf, nextIndex: j };
  }

  while (i < n) {
    const ch = src[i];

    if (ch === '\r') {
      i++;
      continue;
    }

    if (ch === '\n') {
      emitNewline();
      i++;
      continue;
    }

    if (ch === ' ' || ch === '\t') {
      while (i < n && (src[i] === ' ' || src[i] === '\t')) i++;
      if (parts.length > 0 && lastChar !== '\n') pendingSpace = true;
      continue;
    }

    // Single-line comment // ...
    if (ch === '/' && src[i + 1] === '/') {
      i += 2;
      while (i < n && src[i] !== '\n') i++;
      continue;
    }

    // Multi-line comment /* ... */
    if (ch === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      const hasNl = end === -1 ? src.indexOf('\n', i + 2) !== -1 : src.slice(i + 2, end).indexOf('\n') !== -1;
      i = end === -1 ? n : end + 2;
      if (hasNl) emitNewline();
      else if (parts.length > 0 && lastChar !== '\n') pendingSpace = true;
      continue;
    }

    // Quoted string literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      while (j < n) {
        if (src[j] === '\\') { j += 2; continue; }
        if (src[j] === quote || src[j] === '\n') { j++; break; }
        j++;
      }
      emit(src.slice(i, j));
      recordToken('STR', false);
      i = j;
      continue;
    }

    // Template literal
    if (ch === '`') {
      const tpl = scanTemplateLiteral(i);
      emit(tpl.text);
      recordToken('TPL', false);
      i = tpl.nextIndex;
      continue;
    }

    // Regex literal vs division operator
    if (ch === '/' && canStartRegex()) {
      let j = i + 1;
      let inClass = false;
      let valid = false;
      while (j < n) {
        const rc = src[j];
        if (rc === '\n' || rc === '\r') break;
        if (rc === '\\') { j += 2; continue; }
        if (rc === '[') inClass = true;
        else if (rc === ']') inClass = false;
        else if (rc === '/' && !inClass) {
          j++;
          while (j < n && /[a-z]/i.test(src[j])) j++;
          valid = true;
          break;
        }
        j++;
      }
      if (valid) {
        emit(src.slice(i, j));
        recordToken('REGEX', false);
        i = j;
        continue;
      }
    }

    // Identifiers / keywords
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_$]/.test(src[j])) j++;
      const word = src.slice(i, j);
      emit(word);
      recordToken(word, true);
      i = j;
      continue;
    }

    // Numbers
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[0-9a-fA-FxXoObBn._eE]/.test(src[j])) j++;
      emit(src.slice(i, j));
      recordToken('NUM', false);
      i = j;
      continue;
    }

    // Increment / decrement operators
    if ((ch === '+' && src[i + 1] === '+') || (ch === '-' && src[i + 1] === '-')) {
      emit(ch + ch);
      recordToken(ch + ch, false);
      i += 2;
      continue;
    }

    // Punctuation / operators
    emit(ch);
    recordToken(ch, false);
    i++;
  }

  return parts.join('').trim();
}

/**
 * Minifies an Apps Script HTML template while preserving all `<?...?>` scriptlets,
 * `<pre>` and `<textarea>` contents, and `type="application/json"` script blocks.
 */
function minifyHtmlTemplate(html) {
  // 1. Protect all Apps Script server scriptlets `<? ... ?>`
  const scriptlets = [];
  let work = html.replace(/<\?[\s\S]*?\?>/g, (match) => {
    const idx = scriptlets.length;
    scriptlets.push(match);
    return '__UW_SCRIPTLET_' + idx + '__';
  });

  // 2. Protect <pre> and <textarea> blocks verbatim
  const rawBlocks = [];
  work = work.replace(/<(pre|textarea)\b[^>]*>[\s\S]*?<\/\1>/gi, (match) => {
    const idx = rawBlocks.length;
    rawBlocks.push(match);
    return '__UW_RAWBLOCK_' + idx + '__';
  });

  // 3. Extract & minify <style> blocks
  const styleBlocks = [];
  work = work.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, open, body, close) => {
    const idx = styleBlocks.length;
    styleBlocks.push(open + minifyCss(body) + close);
    return '__UW_STYLE_' + idx + '__';
  });

  // 4. Extract & minify <script> blocks (skipping non-JS script tags like application/json)
  const scriptBlocks = [];
  work = work.replace(/(<script\b([^>]*)>)([\s\S]*?)(<\/script>)/gi, (_, open, attrs, body, close) => {
    const idx = scriptBlocks.length;
    const isJson = /type\s*=\s*["']application\/json["']/i.test(attrs || '');
    const isExternal = /\bsrc\s*=/i.test(attrs || '');
    if (isJson || isExternal || !body.trim()) {
      scriptBlocks.push(open + body.trim() + close);
    } else {
      scriptBlocks.push(open + '\n' + minifyJs(body) + '\n' + close);
    }
    return '__UW_SCRIPT_' + idx + '__';
  });

  // 5. Minify remaining HTML markup: strip HTML comments, trim line indentation, drop blank lines
  work = work.replace(/<!--(?!\[if)[\s\S]*?-->/g, '');
  work = work
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .join('\n');
  // Collapse newline between closing and opening block tags without merging inline text spaces
  work = work.replace(/>\n</g, '><');

  // 6. Restore script, style, raw, and scriptlet blocks in reverse order
  work = work.replace(/__UW_SCRIPT_(\d+)__/g, (_, i) => scriptBlocks[Number(i)]);
  work = work.replace(/__UW_STYLE_(\d+)__/g, (_, i) => styleBlocks[Number(i)]);
  work = work.replace(/__UW_RAWBLOCK_(\d+)__/g, (_, i) => rawBlocks[Number(i)]);
  work = work.replace(/__UW_SCRIPTLET_(\d+)__/g, (_, i) => scriptlets[Number(i)]);

  return work;
}

/**
 * Verifies a minified HTML template:
 *  1) Every Apps Script `<?...?>` scriptlet from originalHtml is preserved verbatim & in order.
 *  2) Every executable `<script>` block compiles cleanly in V8 (`new vm.Script`).
 */
function verifyMinifiedHtml(fileName, originalHtml, minifiedHtml) {
  const origScriptlets = originalHtml.match(/<\?[\s\S]*?\?>/g) || [];
  const minScriptlets = minifiedHtml.match(/<\?[\s\S]*?\?>/g) || [];
  if (origScriptlets.length !== minScriptlets.length) {
    throw new Error(fileName + ': scriptlet count mismatch (' + origScriptlets.length + ' vs ' + minScriptlets.length + ')');
  }
  for (let i = 0; i < origScriptlets.length; i++) {
    if (origScriptlets[i] !== minScriptlets[i]) {
      throw new Error(fileName + ': scriptlet #' + i + ' altered during minification');
    }
  }

  let scriptIdx = 0;
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(minifiedHtml)) !== null) {
    const attrs = m[1] || '';
    const body = m[2] || '';
    if (/type\s*=\s*["']application\/json["']/i.test(attrs) || /\bsrc\s*=/i.test(attrs) || !body.trim()) {
      continue;
    }
    const stubbed = body.replace(/<\?[\s\S]*?\?>/g, 'null');
    try {
      new vm.Script(stubbed, { filename: fileName + '#script' + scriptIdx });
    } catch (err) {
      throw new Error(fileName + ' <script>#' + scriptIdx + ' failed JS syntax verification: ' + err.message);
    }
    scriptIdx++;
  }
  return { scriptlets: origScriptlets.length, scriptsVerified: scriptIdx };
}

/**
 * Copies `appDir` into `buildDir` (excluding `tests/`), minifying all `.html` files
 * and verifying every single one before returning a stats report.
 */
function buildStagingDir(opts) {
  const appDir = (opts && opts.appDir) || DEFAULT_APP_DIR;
  const buildDir = (opts && opts.buildDir) || DEFAULT_BUILD_DIR;
  const minHtmlBytes = (opts && typeof opts.minHtmlBytes === 'number') ? opts.minHtmlBytes : 0;

  if (fs.existsSync(buildDir)) {
    fs.rmSync(buildDir, { recursive: true, force: true });
  }
  fs.mkdirSync(buildDir, { recursive: true });

  const entries = fs.readdirSync(appDir, { withFileTypes: true });
  const stats = [];
  let totalOrigHtml = 0;
  let totalMinHtml = 0;
  let copiedFiles = 0;

  for (const ent of entries) {
    if (ent.name === 'tests' || ent.name === 'node_modules' || ent.name === '.git') continue;
    if (ent.isDirectory()) continue;
    const srcPath = path.join(appDir, ent.name);
    const dstPath = path.join(buildDir, ent.name);

    if (ent.name.endsWith('.html')) {
      const orig = fs.readFileSync(srcPath, 'utf8');
      const origBytes = Buffer.byteLength(orig, 'utf8');
      let out = orig;
      let minified = false;
      if (origBytes >= minHtmlBytes) {
        out = minifyHtmlTemplate(orig);
        verifyMinifiedHtml(ent.name, orig, out);
        minified = true;
      }
      const minBytes = Buffer.byteLength(out, 'utf8');
      fs.writeFileSync(dstPath, out, 'utf8');
      totalOrigHtml += origBytes;
      totalMinHtml += minBytes;
      copiedFiles++;
      stats.push({
        file: ent.name,
        minified,
        origBytes,
        minBytes,
        savedBytes: origBytes - minBytes,
        pctSaved: origBytes > 0 ? ((origBytes - minBytes) / origBytes) * 100 : 0
      });
    } else if (
      ent.name.endsWith('.gs') ||
      ent.name.endsWith('.js') ||
      ent.name === 'appsscript.json' ||
      ent.name === '.clasp.json' ||
      ent.name === '.claspignore'
    ) {
      fs.copyFileSync(srcPath, dstPath);
      copiedFiles++;
    }
  }

  return {
    appDir,
    buildDir,
    copiedFiles,
    totalOrigHtml,
    totalMinHtml,
    totalSavedHtml: totalOrigHtml - totalMinHtml,
    totalPctSaved: totalOrigHtml > 0 ? ((totalOrigHtml - totalMinHtml) / totalOrigHtml) * 100 : 0,
    htmlFiles: stats.sort((a, b) => b.origBytes - a.origBytes)
  };
}

function formatKb(bytes) {
  return (bytes / 1024).toFixed(1) + ' KB';
}

function main() {
  const args = process.argv.slice(2);
  const doPush = args.includes('--push');
  const report = buildStagingDir({});

  console.log('Wave AX Part 4 — TA Allocation Staging Build (' + report.buildDir + ')');
  console.log('------------------------------------------------------------------------');
  report.htmlFiles.forEach(f => {
    const name = f.file.padEnd(28);
    console.log(
      '  ' + name +
      formatKb(f.origBytes).padStart(10) + ' -> ' +
      formatKb(f.minBytes).padStart(10) +
      ('  (-' + f.pctSaved.toFixed(1) + '%)').padStart(12)
    );
  });
  console.log('------------------------------------------------------------------------');
  console.log(
    '  TOTAL HTML (' + report.htmlFiles.length + ' files)'.padEnd(30) +
    formatKb(report.totalOrigHtml).padStart(10) + ' -> ' +
    formatKb(report.totalMinHtml).padStart(10) +
    ('  (-' + report.totalPctSaved.toFixed(1) + '%, saved ' + formatKb(report.totalSavedHtml) + ')')
  );
  console.log('  Total staging files: ' + report.copiedFiles + ' (all JS blocks & scriptlets verified OK)');

  if (!doPush) {
    console.log('\nDry-run complete. Re-run with --push to push the minified build to Apps Script @HEAD.');
    return;
  }

  console.log('\nPushing minified staging build to Apps Script @HEAD...');
  const isWin = process.platform === 'win32';
  const claspBin = isWin ? 'npx.cmd' : 'npx';
  const res = spawnSync(claspBin, ['@google/clasp', 'push', '--force'], {
    cwd: report.buildDir,
    stdio: 'inherit',
    shell: isWin
  });
  if (res.error) {
    console.error('clasp push failed to launch:', res.error.message);
    process.exit(1);
  }
  process.exit(res.status || 0);
}

if (require.main === module) {
  main();
}

module.exports = {
  minifyCss,
  minifyJs,
  minifyHtmlTemplate,
  verifyMinifiedHtml,
  buildStagingDir
};
