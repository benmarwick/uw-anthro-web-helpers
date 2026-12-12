/**
 * AiHelperService.gs — Option 1 deterministic UW policy helpers AND Option 2
 * optional server-side Gemini 2.5 Flash-Lite drafting assistant for:
 *   - Q6: Abbreviated transcript title (<=20 chars, ALL CAPS)
 *   - Q13: Anthropology Options (MAGH, HEB, AG, ASc, IA)
 *   - Q17: General Education Designation Justification (UW UCGE rules)
 *
 * Privacy & Security:
 * - Course catalog drafts contain no student/FERPA records.
 * - GEMINI_API_KEY is stored privately in Script Properties (never in the Sheet,
 *   never in GitHub, never sent to the browser) and passed via x-goog-api-key header.
 * - Per-user rate limit (25 calls/hour via CacheService).
 */

var CP_GEMINI_MODEL_ = 'gemini-2.5-flash-lite';

var CP_ABBREV_STOP_WORDS_ = {
  THE: 1, OF: 1, AND: 1, IN: 1, TO: 1, FOR: 1, A: 1, AN: 1, ON: 1,
  WITH: 1, BY: 1, AS: 1, FROM: 1, AT: 1, INTO: 1, THROUGH: 1
};

var CP_ABBREV_MAP_ = {
  ANTHROPOLOGY: 'ANTH',
  ANTHROPOLOGICAL: 'ANTH',
  ARCHAEOLOGY: 'ARCH',
  ARCHAEOLOGICAL: 'ARCH',
  ARCHEOLOGY: 'ARCH',
  BIOLOGICAL: 'BIO',
  BIOLOGY: 'BIO',
  EVOLUTIONARY: 'EVOL',
  EVOLUTION: 'EVOL',
  INTRODUCTION: 'INTRO',
  INTRODUCTORY: 'INTRO',
  COMPUTATIONAL: 'COMP',
  CONTEMPORARY: 'CONTEMP',
  ENVIRONMENTAL: 'ENV',
  ENVIRONMENT: 'ENV',
  QUANTITATIVE: 'QUANT',
  QUALITATIVE: 'QUAL',
  ETHNOGRAPHY: 'ETHNOG',
  ETHNOGRAPHIC: 'ETHNOG',
  INDIGENOUS: 'INDIG',
  MEDICAL: 'MED',
  MEDICINE: 'MED',
  GLOBAL: 'GLOB',
  GLOBALIZATION: 'GLOBALIZ',
  HEALTH: 'HLTH',
  SOCIOCULTURAL: 'SOCIO',
  CULTURAL: 'CULT',
  CULTURE: 'CULT',
  CULTURES: 'CULT',
  HUMAN: 'HUM',
  HUMANS: 'HUM',
  DEVELOPMENT: 'DEV',
  PERSPECTIVES: 'PERSP',
  PERSPECTIVE: 'PERSP',
  HISTORY: 'HIST',
  HISTORICAL: 'HIST',
  METHODS: 'METH',
  METHODOLOGY: 'METH',
  THEORY: 'THEORY',
  THEORIES: 'THEORY',
  RESEARCH: 'RES',
  ANALYSIS: 'ANAL',
  ANALYTICAL: 'ANAL',
  SPATIAL: 'SPATIAL',
  TECHNOLOGY: 'TECH',
  TECHNOLOGIES: 'TECH',
  SCIENCE: 'SCI',
  SCIENCES: 'SCI',
  SCIENTIFIC: 'SCI',
  STUDIES: 'STDY',
  COMMUNITY: 'COMM',
  COMMUNITIES: 'COMM',
  POLITICAL: 'POL',
  POLITICS: 'POL',
  ECONOMIC: 'ECON',
  ECONOMY: 'ECON',
  ECONOMIES: 'ECON',
  ECOLOGY: 'ECOL',
  ECOLOGICAL: 'ECOL',
  SOCIETY: 'SOC',
  SOCIAL: 'SOC',
  LABORATORY: 'LAB',
  SEMINAR: 'SEM',
  MODERN: 'MOD',
  ANCIENT: 'ANC',
  PREHISTORIC: 'PREH',
  PREHISTORY: 'PREH',
  FORENSIC: 'FOREN',
  GENETICS: 'GENET',
  GENOMICS: 'GENOM',
  PRIMATE: 'PRIM',
  PRIMATES: 'PRIM',
  OSTEOLOGY: 'OSTEO',
  MIGRATION: 'MIGR',
  HERITAGE: 'HERIT',
  LANGUAGE: 'LANG',
  LINGUISTIC: 'LING',
  LINGUISTICS: 'LING',
  CLIMATE: 'CLIM',
  SYSTEMS: 'SYS',
  DIGITAL: 'DIG',
  PUBLIC: 'PUB',
  PACIFIC: 'PAC',
  NORTHWEST: 'NW',
  AMERICAN: 'AMER',
  AMERICA: 'AMER',
  AMERICAS: 'AMER',
  AFRICA: 'AFR',
  AFRICAN: 'AFR',
  ASIA: 'ASIA',
  ASIAN: 'ASIAN',
  LATIN: 'LAT',
  EUROPEAN: 'EUR',
  EUROPE: 'EUR',
  IMMUNOLOGY: 'IMMUN',
  NUTRITION: 'NUTR',
  BEHAVIOR: 'BEHAV',
  BEHAVIORAL: 'BEHAV',
  IDENTITY: 'IDENT',
  RELIGION: 'RELIG',
  INEQUALITY: 'INEQ',
  JUSTICE: 'JUST',
  URBAN: 'URB',
  MATERIAL: 'MAT',
  LANDSCAPE: 'LANDSC',
  LANDSCAPES: 'LANDSC',
  PRACTICUM: 'PRACT',
  FIELDWORK: 'FIELD'
};

var CP_ANTHRO_OPTION_RULES_ = [
  {
    label: 'Medical Anthropology and Global Health (MAGH)',
    prefixBoost: { 'BIO A': 1, ANTH: 1 },
    keywords: [
      'medical', 'health', 'global health', 'illness', 'disease', 'epidemiology',
      'clinic', 'clinical', 'healing', 'medicine', 'biomedicine', 'immunology',
      'nutrition', 'pandemic', 'public health', 'mental health', 'disability',
      'reproductive', 'maternal', 'aging', 'mortality', 'bioethics', 'care', 'wellbeing'
    ]
  },
  {
    label: 'Human Evolutionary Biology (HEB)',
    prefixBoost: { 'BIO A': 2 },
    keywords: [
      'evolution', 'evolutionary', 'primate', 'primates', 'hominin', 'hominid',
      'osteology', 'skeleton', 'skeletal', 'genetics', 'genomics', 'dna', 'fossil',
      'paleoanthropology', 'morphology', 'anatomy', 'biology', 'biological',
      'adaptation', 'reproduction', 'life history', 'behavior', 'behavioral ecology',
      'bioarchaeology', 'forensic', 'physiology', 'immunology', 'biodemography', 'demography'
    ]
  },
  {
    label: 'Anthropology of Globalization (AG)',
    prefixBoost: { ANTH: 1 },
    keywords: [
      'global', 'globalization', 'transnational', 'migration', 'migrant', 'diaspora',
      'capitalism', 'development', 'neoliberal', 'economy', 'economic', 'trade',
      'border', 'borders', 'citizenship', 'state', 'urban', 'media', 'human rights',
      'colonialism', 'postcolonial', 'empire', 'inequality', 'labor', 'food systems',
      'climate', 'environment', 'sustainability', 'politics', 'political', 'social movement'
    ]
  },
  {
    label: 'Archaeological Sciences (ASc)',
    prefixBoost: { ARCHY: 2 },
    keywords: [
      'archaeology', 'archaeological', 'archeology', 'geoarchaeology', 'zooarchaeology',
      'paleoethnobotany', 'archaeobotany', 'lithic', 'ceramic', 'pottery', 'artifact',
      'excavation', 'stratigraphy', 'radiocarbon', 'dating', 'isotope', 'gis',
      'spatial', 'remote sensing', 'computational', 'quantitative', 'material culture',
      'museum', 'conservation', 'landscape', 'ancient', 'prehistoric', 'prehistory', 'field'
    ]
  },
  {
    label: 'Indigenous Archaeology (IA)',
    prefixBoost: { ARCHY: 1 },
    keywords: [
      'indigenous', 'native', 'tribal', 'tribe', 'tribes', 'first nations',
      'pacific northwest', 'coast salish', 'nagpra', 'repatriation', 'sovereignty',
      'decolonizing', 'decolonial', 'collaborative archaeology', 'community archaeology',
      'heritage', 'stewardship', 'traditional ecological knowledge', 'ancestral',
      'treaty', 'settler colonialism', 'museum'
    ]
  }
];

function cpSanitizeAbbrevCandidate_(raw) {
  var cleaned = String(raw || '')
    .toUpperCase()
    .replace(/&/g, ' ')
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= 20) return cleaned;
  // Trim cleanly at word boundary if possible
  var words = cleaned.split(' ');
  var out = '';
  for (var i = 0; i < words.length; i++) {
    var next = out ? (out + ' ' + words[i]) : words[i];
    if (next.length <= 20) out = next;
    else break;
  }
  return out || cleaned.slice(0, 20).trim();
}

function cpSuggestAbbrevTitles_(courseTitle) {
  var raw = String(courseTitle || '').trim();
  if (!raw) return [];
  var tokens = raw
    .toUpperCase()
    .replace(/&/g, ' ')
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (!tokens.length) return [];

  var results = [];
  function addCandidate(str) {
    var c = cpSanitizeAbbrevCandidate_(str);
    if (c && c.length <= 20 && results.indexOf(c) === -1) results.push(c);
  }

  // Exact upper title if it already fits <= 20 chars
  var joinedRaw = tokens.join(' ');
  if (joinedRaw.length <= 20) addCandidate(joinedRaw);

  var keyWords = tokens.filter(function (w) { return !CP_ABBREV_STOP_WORDS_[w]; });
  if (!keyWords.length) keyWords = tokens.slice();

  // Variant 1: Abbreviate known terms greedily up to 20 chars
  var mapped = keyWords.map(function (w) { return CP_ABBREV_MAP_[w] || w; });
  var v1 = [];
  var len1 = 0;
  for (var i = 0; i < mapped.length; i++) {
    var w = mapped[i];
    var addLen = v1.length ? (w.length + 1) : w.length;
    if (len1 + addLen <= 20) {
      v1.push(w);
      len1 += addLen;
    } else if (!v1.length) {
      v1.push(w.slice(0, 20));
      len1 = v1[0].length;
    }
  }
  addCandidate(v1.join(' '));

  // Variant 2: Aggressive 4-5 char stems for unmapped long words so more concepts fit
  var compact = keyWords.map(function (w) {
    if (CP_ABBREV_MAP_[w]) return CP_ABBREV_MAP_[w];
    return w.length > 6 ? w.slice(0, 5) : w;
  });
  var v2 = [];
  var len2 = 0;
  for (var j = 0; j < compact.length; j++) {
    var cw = compact[j];
    var add2 = v2.length ? (cw.length + 1) : cw.length;
    if (len2 + add2 <= 20) {
      v2.push(cw);
      len2 += add2;
    }
  }
  addCandidate(v2.join(' '));

  // Variant 3: First full key words without abbreviations if they fit nicely
  var v3 = [];
  var len3 = 0;
  for (var k = 0; k < keyWords.length; k++) {
    var fw = keyWords[k];
    var add3 = v3.length ? (fw.length + 1) : fw.length;
    if (len3 + add3 <= 20) {
      v3.push(fw);
      len3 += add3;
    } else break;
  }
  if (v3.length) addCandidate(v3.join(' '));

  return results.slice(0, 3);
}

function cpSuggestAnthroOptions_(coursePrefix, courseTitle, catalogDescription) {
  var pre = String(coursePrefix || '').trim().toUpperCase();
  var text = (' ' + String(courseTitle || '') + ' ' + String(catalogDescription || '') + ' ')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ');
  if (text.trim().length < 3 && !pre) {
    return { options: [], matches: [], rationale: 'Enter a course title and catalog description first to see suggested Anthropology Options.' };
  }

  var scored = CP_ANTHRO_OPTION_RULES_.map(function (rule) {
    var matched = [];
    rule.keywords.forEach(function (kw) {
      if (text.indexOf(' ' + kw + ' ') !== -1 || (kw.indexOf(' ') !== -1 && text.indexOf(kw) !== -1)) {
        matched.push(kw);
      }
    });
    var boost = (rule.prefixBoost && rule.prefixBoost[pre]) || 0;
    // Require at least 1 keyword match (or 2+ score) so prefix alone doesn't over-suggest
    var score = matched.length * 2 + (matched.length > 0 ? boost : 0);
    return { label: rule.label, matched: matched, score: score };
  }).filter(function (item) {
    return item.matched.length > 0;
  }).sort(function (a, b) {
    return b.score - a.score;
  });

  if (!scored.length) {
    return {
      options: ['Not relevant to any option'],
      matches: [],
      rationale: 'No strong option-specific terms were detected yet; select any relevant option(s) manually or choose "Not relevant to any option".'
    };
  }

  var top = scored.slice(0, 3);
  return {
    options: top.map(function (x) { return x.label; }),
    matches: top.map(function (x) { return { label: x.label, terms: x.matched.slice(0, 4) }; }),
    rationale: top.map(function (x) {
      return x.label.split(' (')[0] + ' (matched: ' + x.matched.slice(0, 3).join(', ') + ')';
    }).join('; ') + '.'
  };
}

function cpSuggestGenEd_(coursePrefix, courseNumber, courseTitle, catalogDescription) {
  var pre = String(coursePrefix || '').trim().toUpperCase();
  var numMatch = String(courseNumber || '').match(/\d+/);
  var level = numMatch ? parseInt(numMatch[0], 10) : 0;
  if (level >= 500) {
    return {
      genEd: ['None'],
      rationale: '500-level graduate courses normally select None for undergraduate General Education requirements.'
    };
  }
  var text = (' ' + String(courseTitle || '') + ' ' + String(catalogDescription || '') + ' ')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ');

  var out = [];
  var reasons = [];
  var aoiScores = [
    {
      label: 'Social Sciences (SSc)',
      score: (pre === 'ANTH' || pre === 'ARCHY' ? 1 : 0) +
        ['social', 'society', 'culture', 'cultural', 'political', 'economic', 'economy', 'ethnography', 'archaeology', 'archaeological', 'community', 'global', 'globalization', 'migration', 'inequality', 'policy', 'institution', 'farming', 'food', 'sovereignty', 'anthropology', 'human', 'urban', 'state', 'history'].filter(function (k) { return text.indexOf(' ' + k + ' ') !== -1; }).length
    },
    {
      label: 'Natural Sciences (NSc)',
      score: (pre === 'BIO A' ? 2 : 0) +
        ['biology', 'biological', 'evolution', 'evolutionary', 'genetics', 'genomics', 'gmo', 'biotechnology', 'ecology', 'ecological', 'climate', 'osteology', 'primate', 'primates', 'immunology', 'physiology', 'anatomy', 'laboratory', 'lab', 'isotope', 'geoarchaeology', 'zooarchaeology', 'paleoethnobotany', 'fossil', 'scientific', 'biomedical', 'nutrition', 'disease'].filter(function (k) { return text.indexOf(' ' + k + ' ') !== -1; }).length
    },
    {
      label: 'Arts & Humanities (A&H)',
      score: ['art', 'arts', 'literature', 'visual', 'film', 'music', 'aesthetics', 'philosophy', 'ethics', 'religion', 'heritage', 'museum', 'narrative', 'performance', 'language', 'poetics', 'media'].filter(function (k) { return text.indexOf(' ' + k + ' ') !== -1; }).length
    }
  ].filter(function (a) { return a.score >= 2; }).sort(function (a, b) { return b.score - a.score; });

  aoiScores.slice(0, 2).forEach(function (a) {
    out.push(a.label);
    reasons.push(a.label);
  });

  if (['quantitative', 'statistics', 'statistical', 'gis', 'spatial', 'computational', 'modeling', 'data', 'python', 'programming', 'probability', 'demography', 'biodemography'].some(function (k) { return text.indexOf(' ' + k + ' ') !== -1; })) {
    out.push('Reasoning (RSN)');
    reasons.push('RSN (quantitative/computational focus)');
  }
  if (['diversity', 'indigenous', 'race', 'racial', 'gender', 'colonialism', 'decolonizing', 'inequality', 'justice', 'sovereignty', 'marginalized', 'power', 'identity', 'tribe', 'tribal', 'diaspora'].some(function (k) { return text.indexOf(' ' + k + ' ') !== -1; })) {
    out.push('Diversity (DIV)');
    reasons.push('DIV (sociocultural diversity/power focus)');
  }
  if (['writing intensive', 'revision', 'drafting', 'essays', 'research paper'].some(function (k) { return text.indexOf(k) !== -1; })) {
    out.push('Writing (W)');
    reasons.push('W (writing-intensive components)');
  }

  if (!out.length) {
    return {
      genEd: ['Social Sciences (SSc)'],
      rationale: 'Default Anthropology undergraduate fit is Social Sciences (SSc); adjust based on which areas represent ≥50% of your syllabus.'
    };
  }
  return {
    genEd: out,
    rationale: 'Suggested based on your title and catalog description: ' + reasons.join(', ') + '. Confirm each requested Area of Inquiry covers ≥50% of course content.'
  };
}

function cpBuildGenEdScaffold_(payload) {
  var p = payload || {};
  var ge = Array.isArray(p.genEd) ? p.genEd.filter(function (v) { return v && v !== 'None'; }) : [];
  if (!ge.length) {
    return 'Select one or more General Education designations in Step 2 first to generate a tailored UW UCGE justification starter.';
  }
  var courseLabel = [String(p.coursePrefix || '').trim(), String(p.courseNumber || '').trim()].filter(Boolean).join(' ') || 'This course';
  var title = String(p.courseTitle || '').trim();
  var desc = String(p.catalogDescription || '').trim();

  var criteria = {
    'Arts & Humanities (A&H)': 'interpreting cultural expression, aesthetic forms, history, ethics, and humanistic inquiry',
    'Social Sciences (SSc)': 'analyzing human social institutions, cultural processes, and empirical social-scientific theories and methods',
    'Natural Sciences (NSc)': 'applying scientific inquiry, empirical observation, biological/physical evidence, and quantitative or laboratory analysis',
    'Writing (W)': 'completing at least 10–15 pages of graded, out-of-class writing with explicit instructor feedback and substantive revision',
    'Reasoning (RSN)': 'practicing formal, statistical, computational, or quantitative reasoning on primary datasets and analytical problems',
    'Diversity (DIV)': 'critically examining sociocultural, political, and economic diversity, structural inequality, and power relations in the United States and/or globally',
    'English Composition (C)': 'developing foundational university-level expository writing through iterative drafting, revision, and peer/instructor critique'
  };

  var opening = courseLabel + (title ? (': ' + title) : '') + ' requests ' + ge.join(' and ') + ' General Education designation' + (ge.length > 1 ? 's' : '') + '. ';
  if (desc) {
    opening += 'As reflected in the catalog description, the course focuses on ' + desc.replace(/\.$/, '').charAt(0).toLowerCase() + desc.replace(/\.$/, '').slice(1) + '. ';
  }

  var bodyParts = ge.map(function (desig) {
    var focus = criteria[desig] || 'meeting the official UW General Education criteria';
    return 'For ' + desig + ', more than 50% of weekly readings, class sessions, and graded assessments center on ' + focus +
      ' — specifically through [name 2–3 key readings, labs, or graded assignments from your syllabus].';
  });

  var closing = 'Both the attached syllabus schedule and the course Learning Objectives explicitly reflect these ' +
    ge.join(' / ') + ' competencies and how student mastery is evaluated.';

  return opening + bodyParts.join(' ') + ' ' + closing;
}

function cpGetGeminiApiKey_() {
  if (typeof PropertiesService === 'undefined' || !PropertiesService.getScriptProperties) return '';
  try {
    return String(PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY') || '').trim();
  } catch (_) {
    return '';
  }
}

function cpPromptSetGeminiApiKey() {
  var ui = SpreadsheetApp.getUi();
  var existing = cpGetGeminiApiKey_();
  var statusLine = existing
    ? 'A Gemini API key is currently saved (ending in ...' + existing.slice(-4) + ').\n\nPaste a new key to replace it, or leave blank and click OK to disable AI suggestions.'
    : 'No Gemini API key is currently saved.\n\nGet a free key at https://aistudio.google.com/apikey and paste it below. It is stored privately in Apps Script Properties (never in this spreadsheet or GitHub).';
  var resp = ui.prompt('Set Private Gemini API Key (Course Proposal AI Helper)', statusLine, ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  var key = String(resp.getResponseText() || '').trim();
  var props = PropertiesService.getScriptProperties();
  if (!key) {
    props.deleteProperty('GEMINI_API_KEY');
    ui.alert('Gemini API key cleared. The form will continue using instant built-in suggestions without AI.');
    return;
  }
  if (key.length < 20 || /\s/.test(key)) {
    ui.alert('That does not look like a valid Google AI Studio API key (keys have no spaces and are ~39 characters). Nothing was saved.');
    return;
  }
  props.setProperty('GEMINI_API_KEY', key);
  // Immediately probe external request permission & API key connectivity
  try {
    cpCallGeminiJson_('Return JSON: {"ok": true}');
    ui.alert('Saved & verified! Gemini 2.5 Flash-Lite responded cleanly and is now live on the Course Proposal form (key ending in ...' + key.slice(-4) + ').');
  } catch (err) {
    ui.alert('Key saved (ending in ...' + key.slice(-4) + '), but the live connection check returned: ' + err.message + '\n\nIf it mentions external_request permission, click Anthro Curriculum -> Test Gemini Connection (Authorize) once to approve.');
  }
}

function cpAuthorizeExternalRequests() {
  // Run this once in the Apps Script Editor to approve the "Connect to an external service" scope.
  var out = cpCallGeminiJson_('Return strict JSON only: {"status": "connected"}');
  Logger.log('Gemini 2.5 Flash-Lite connected: ' + JSON.stringify(out));
  return out;
}

function cpTestGeminiConnection() {
  var ui = SpreadsheetApp.getUi();
  if (!cpGetGeminiApiKey_()) {
    ui.alert('No Gemini API key is saved yet. Run "Set / Update Gemini API Key (Private)" first.');
    return;
  }
  try {
    var out = cpCallGeminiJson_('Return strict JSON only: {"status": "connected"}');
    ui.alert('Success! External request permission is authorized and Gemini 2.5 Flash-Lite replied: ' + JSON.stringify(out));
  } catch (err) {
    if (/permission|external_request/i.test(String(err && err.message || ''))) {
      ui.alert('Google requires approving the new "Connect to an external service" scope once inside the Apps Script Editor:\n\n1. In this Sheet, click Extensions -> Apps Script\n2. Open AiHelperService.gs\n3. Select "cpAuthorizeExternalRequests" in the top toolbar and click Run -> Review permissions -> Allow.');
      return;
    }
    ui.alert('Connection check failed: ' + err.message);
  }
}

function cpDiscoverGeminiModel_(apiKey) {
  var resp = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
    method: 'get',
    headers: { 'x-goog-api-key': apiKey },
    muteHttpExceptions: true
  });
  if (resp.getResponseCode() < 200 || resp.getResponseCode() >= 300) return '';
  var data = JSON.parse(resp.getContentText() || '{}');
  var models = Array.isArray(data.models) ? data.models : [];
  var candidates = models.filter(function (m) {
    var name = String(m.name || '').toLowerCase();
    var methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : [];
    if (methods.indexOf('generateContent') === -1) return false;
    if (name.indexOf('gemini') === -1) return false;
    if (/embedding|image|imagen|veo|tts|audio|live|robotics|computer-use|aqa|bisect/.test(name)) return false;
    return true;
  }).map(function (m) {
    var shortName = String(m.name || '').replace(/^models\//, '');
    var score = 0;
    if (/flash-lite/i.test(shortName)) score += 40;
    else if (/flash/i.test(shortName)) score += 30;
    if (/latest/i.test(shortName)) score += 10;
    if (/preview|exp/i.test(shortName)) score -= 5;
    var verMatch = shortName.match(/gemini-(\d+(?:\.\d+)?)/i);
    if (verMatch) score += parseFloat(verMatch[1]) * 10;
    return { name: shortName, score: score };
  }).sort(function (a, b) { return b.score - a.score; });

  return candidates.length ? candidates[0].name : '';
}

function cpCallGeminiJson_(promptText) {
  var apiKey = cpGetGeminiApiKey_();
  if (!apiKey) throw new Error('Gemini AI helper is not configured yet.');

  var cache = (typeof CacheService !== 'undefined' && CacheService.getScriptCache) ? CacheService.getScriptCache() : null;
  var cachedModel = '';
  try { if (cache) cachedModel = String(cache.get('CP_GEMINI_ACTIVE_MODEL') || '').trim(); } catch (_) {}

  function buildPayload(disableThinking) {
    var genCfg = {
      temperature: 0.3,
      maxOutputTokens: 1200,
      responseMimeType: 'application/json'
    };
    if (disableThinking) {
      genCfg.thinkingConfig = { thinkingBudget: 0 };
    }
    return JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: String(promptText || '') }] }],
      generationConfig: genCfg
    });
  }

  var fastPayloadStr = buildPayload(true);
  var plainPayloadStr = buildPayload(false);

  function tryModel(modelName) {
    var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelName) + ':generateContent';
    var resp = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-goog-api-key': apiKey },
      payload: fastPayloadStr,
      muteHttpExceptions: true
    });
    var code = resp.getResponseCode();
    var text = resp.getContentText() || '';
    // If this model doesn't support thinkingBudget: 0 (HTTP 400), retry without thinkingConfig
    if (code === 400 && /thinking/i.test(text)) {
      resp = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        headers: { 'x-goog-api-key': apiKey },
        payload: plainPayloadStr,
        muteHttpExceptions: true
      });
      code = resp.getResponseCode();
      text = resp.getContentText() || '';
    }
    return { code: code, text: text, model: modelName };
  }

  var modelsToTry = [];
  if (cachedModel) modelsToTry.push(cachedModel);
  [CP_GEMINI_MODEL_, 'gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.0-flash'].forEach(function (m) {
    if (m && modelsToTry.indexOf(m) === -1) modelsToTry.push(m);
  });

  var lastRes = null;
  for (var i = 0; i < modelsToTry.length; i++) {
    lastRes = tryModel(modelsToTry[i]);
    if (lastRes.code >= 200 && lastRes.code < 300) {
      try { if (cache) cache.put('CP_GEMINI_ACTIVE_MODEL', lastRes.model, 21600); } catch (_) {}
      break;
    }
    if (lastRes.code !== 404) break;
  }

  // If all hardcoded model names returned 404, auto-discover the best active model for this API key
  if (lastRes && lastRes.code === 404) {
    var discovered = cpDiscoverGeminiModel_(apiKey);
    if (discovered && modelsToTry.indexOf(discovered) === -1) {
      lastRes = tryModel(discovered);
      if (lastRes.code >= 200 && lastRes.code < 300) {
        try { if (cache) cache.put('CP_GEMINI_ACTIVE_MODEL', lastRes.model, 21600); } catch (_) {}
      }
    }
  }

  if (!lastRes || lastRes.code < 200 || lastRes.code >= 300) {
    var detail = '';
    try {
      var errObj = JSON.parse((lastRes && lastRes.text) || '{}');
      if (errObj && errObj.error && errObj.error.message) detail = ' (' + errObj.error.message.slice(0, 140) + ')';
    } catch (_) {}
    throw new Error('Gemini API returned HTTP ' + (lastRes ? lastRes.code : 'unknown') + detail + '. Using built-in suggestion instead.');
  }

  var parsed = JSON.parse(lastRes.text);
  var parts = (((parsed.candidates || [])[0] || {}).content || {}).parts || [];
  var answerParts = parts.filter(function (pt) { return pt && !pt.thought && pt.text; });
  var outStr = answerParts.length ? answerParts.map(function (pt) { return String(pt.text); }).join('').trim() : '';
  if (!outStr) throw new Error('Empty AI response.');
  outStr = outStr.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/\s*```$/i, '').trim();
  return JSON.parse(outStr);
}

function suggestCourseProposalField(req) {
  var email = cpAssertUwUser_();
  var r = req || {};
  var target = String(r.target || '').trim();
  var p = r.payload || {};

  // Rate limit: 25 AI calls/hour per UW user
  try {
    if (typeof CacheService !== 'undefined' && CacheService.getScriptCache) {
      var cache = CacheService.getScriptCache();
      var rk = 'CP_AI_' + email;
      var cnt = Number(cache.get(rk) || 0);
      if (cnt >= 25) {
        return { ok: false, error: 'Hourly AI suggestion limit reached (25/hour). You can still use the instant built-in helper.' };
      }
      cache.put(rk, String(cnt + 1), 3600);
    }
  } catch (_) {}

  var prefix = String(p.coursePrefix || '').trim();
  var num = String(p.courseNumber || '').trim();
  var title = String(p.courseTitle || '').trim().slice(0, 160);
  var desc = String(p.catalogDescription || '').trim().slice(0, 1200);
  var genEd = Array.isArray(p.genEd) ? p.genEd.filter(function (v) { return v && v !== 'None'; }) : [];

  if (!cpGetGeminiApiKey_()) {
    return { ok: false, error: 'AI drafting helper is not enabled yet (no GEMINI_API_KEY configured). Use the instant built-in suggestion.' };
  }

  try {
    if (target === 'abbrevTitle') {
      if (!title) return { ok: false, error: 'Enter a Course Title in Question 5 first.' };
      var prompt1 = [
        'You are helping a University of Washington Anthropology instructor create a UW Registrar abbreviated transcript title.',
        'Strict UW rules:',
        '- MAXIMUM 20 characters including spaces.',
        '- ALL CAPITAL LETTERS ONLY (A-Z, 0-9, spaces). No ampersands (&), colons, hyphens, or punctuation.',
        '- Use ONLY words or standard abbreviations derived from the full course title.',
        'Full course title: "' + title + '"',
        'Return strict JSON only: {"candidates": ["OPTION 1", "OPTION 2", "OPTION 3"]}'
      ].join('\n');
      var res1 = cpCallGeminiJson_(prompt1);
      var rawList = Array.isArray(res1.candidates) ? res1.candidates : [];
      var cleanList = [];
      rawList.forEach(function (c) {
        var s = cpSanitizeAbbrevCandidate_(c);
        if (s && s.length <= 20 && cleanList.indexOf(s) === -1) cleanList.push(s);
      });
      if (!cleanList.length) cleanList = cpSuggestAbbrevTitles_(title);
      cpAudit_(email, 'AI_SUGGEST', '', '', '', { target: 'abbrevTitle' });
      return { ok: true, source: 'gemini', candidates: cleanList.slice(0, 3) };
    }

    if (target === 'genEd') {
      if (!title && !desc) return { ok: false, error: 'Enter a Course Title or Catalog Description first.' };
      var validGe = CP_CONFIG.OPTIONS.genEd;
      var aoiSet = CP_CONFIG.OPTIONS.areasOfInquiry;
      var promptGe = [
        'You are advising a University of Washington Department of Anthropology instructor on Question 12 (General Education Requirements) under UW UCGE rules.',
        'Allowed labels (return ONLY exact strings from this list):',
        validGe.map(function (o) { return '- ' + o; }).join('\n'),
        'Strict UW rules:',
        '- If course number is 500 or higher (graduate), return ["None"].',
        '- Select AT MOST TWO Areas of Inquiry (Arts & Humanities (A&H), Social Sciences (SSc), Natural Sciences (NSc)), and only when >=50% of course content fits.',
        '- Only include Reasoning (RSN), Diversity (DIV), or Writing (W) if strongly supported by the title/description.',
        '- "None" is mutually exclusive with all other selections.',
        'Course prefix: ' + (prefix || '(not chosen)'),
        'Course number: ' + (num || '(not chosen)'),
        'Course title: ' + (title || '(blank)'),
        'Catalog description: ' + (desc || '(blank)'),
        'Give a concise 1-2 sentence rationale.',
        'Return strict JSON only: {"genEd": ["..."], "rationale": "..."}'
      ].join('\n');
      var resGe = cpCallGeminiJson_(promptGe);
      var rawGe = (Array.isArray(resGe.genEd) ? resGe.genEd : []).filter(function (v) { return validGe.indexOf(v) !== -1; });
      if (rawGe.indexOf('None') !== -1 && rawGe.length > 1) rawGe = rawGe.filter(function (v) { return v !== 'None'; });
      var aoiSeen = 0;
      var cleanGe = [];
      rawGe.forEach(function (v) {
        if (cleanGe.indexOf(v) !== -1) return;
        if (aoiSet.indexOf(v) !== -1) {
          if (aoiSeen >= 2) return;
          aoiSeen++;
        }
        cleanGe.push(v);
      });
      if (!cleanGe.length) cleanGe = cpSuggestGenEd_(prefix, num, title, desc).genEd;
      cpAudit_(email, 'AI_SUGGEST', '', '', '', { target: 'genEd' });
      return { ok: true, source: 'gemini', genEd: cleanGe, rationale: String(resGe.rationale || '').trim().slice(0, 420) };
    }

    if (target === 'anthroOptions') {
      if (!title && !desc) return { ok: false, error: 'Enter a Course Title or Catalog Description first.' };
      var validOpts = CP_CONFIG.OPTIONS.anthroOptions;
      var prompt2 = [
        'You are advising a University of Washington Department of Anthropology instructor on which undergraduate Anthropology Options their course fits.',
        'Allowed option labels (return ONLY exact strings from this list):',
        validOpts.map(function (o) { return '- ' + o; }).join('\n'),
        'Course prefix: ' + (prefix || '(not chosen)'),
        'Course number: ' + (num || '(not chosen)'),
        'Course title: ' + (title || '(blank)'),
        'Catalog description: ' + (desc || '(blank)'),
        'Select 1–2 best-fitting options, or ["Not relevant to any option"] if none genuinely fit. Give a 1–2 sentence rationale.',
        'Return strict JSON only: {"options": ["..."], "rationale": "..."}'
      ].join('\n');
      var res2 = cpCallGeminiJson_(prompt2);
      var chosen = (Array.isArray(res2.options) ? res2.options : []).filter(function (o) {
        return validOpts.indexOf(o) !== -1;
      });
      if (!chosen.length) chosen = ['Not relevant to any option'];
      cpAudit_(email, 'AI_SUGGEST', '', '', '', { target: 'anthroOptions' });
      return { ok: true, source: 'gemini', options: chosen, rationale: String(res2.rationale || '').trim().slice(0, 400) };
    }

    if (target === 'genEdJustification') {
      if (!genEd.length) return { ok: false, error: 'Check one or more General Education designations in Question 12 first.' };
      if (!title && !desc) return { ok: false, error: 'Enter a Course Title and Catalog Description first.' };
      var prompt3 = [
        'You are helping a University of Washington Anthropology instructor draft Question 17 (General Education Designation Justification) for the UW Curriculum Office / UCGE.',
        'UW UCGE review criteria:',
        '- Clearly address EVERY requested General Education designation.',
        '- Explain how at least 50% of course content, readings, and graded work address the requested Area(s) of Inquiry / skills (for W: 10–15 pages of graded writing with feedback and revision; for RSN: formal/quantitative/statistical reasoning; for DIV: sociocultural/political/economic diversity and power).',
        '- Keep tone concrete, academic, concise (110–170 words, single cohesive paragraph, no bullet lists, no fabricated author citations — use brief bracketed placeholders like [specific syllabus assignment] where the instructor should plug in details).',
        'Course: ' + [prefix, num, title].filter(Boolean).join(' '),
        'Catalog description: ' + (desc || '(blank)'),
        'Requested General Education designation(s): ' + genEd.join(', '),
        'Return strict JSON only: {"draft": "..."}'
      ].join('\n');
      var res3 = cpCallGeminiJson_(prompt3);
      var draft = String(res3.draft || '').trim().slice(0, 2200);
      if (!draft) draft = cpBuildGenEdScaffold_(p);
      cpAudit_(email, 'AI_SUGGEST', '', '', '', { target: 'genEdJustification' });
      return { ok: true, source: 'gemini', draft: draft };
    }

    return { ok: false, error: 'Unsupported suggestion target.' };
  } catch (err) {
    cpLog_('WARN', 'suggestCourseProposalField', err.message, { target: target });
    // Graceful fallback to instant built-in helper
    if (target === 'abbrevTitle') {
      return { ok: true, source: 'builtin_fallback', warning: err.message, candidates: cpSuggestAbbrevTitles_(title) };
    }
    if (target === 'genEd') {
      var fbGe = cpSuggestGenEd_(prefix, num, title, desc);
      return { ok: true, source: 'builtin_fallback', warning: err.message, genEd: fbGe.genEd, rationale: fbGe.rationale };
    }
    if (target === 'anthroOptions') {
      var fb = cpSuggestAnthroOptions_(prefix, title, desc);
      return { ok: true, source: 'builtin_fallback', warning: err.message, options: fb.options, rationale: fb.rationale };
    }
    if (target === 'genEdJustification') {
      return { ok: true, source: 'builtin_fallback', warning: err.message, draft: cpBuildGenEdScaffold_(p) };
    }
    return { ok: false, error: err.message };
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    cpSanitizeAbbrevCandidate_: cpSanitizeAbbrevCandidate_,
    cpSuggestAbbrevTitles_: cpSuggestAbbrevTitles_,
    cpSuggestGenEd_: cpSuggestGenEd_,
    cpSuggestAnthroOptions_: cpSuggestAnthroOptions_,
    cpBuildGenEdScaffold_: cpBuildGenEdScaffold_
  };
}
