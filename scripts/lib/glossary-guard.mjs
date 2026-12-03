/**
 * @typedef {Object} GlossaryRule
 * @property {string} owner
 * @property {string} avoidTerm
 * @property {string} normalized
 * @property {string | null} derivedFrom
 * @property {string[]} forms
 */

/**
 * @typedef {Object} GlossaryException
 * @property {string} id
 * @property {string} term
 * @property {string | RegExp} pattern
 * @property {string | RegExp | Array<string | RegExp>} [contexts]
 * @property {string} reason
 */

/**
 * @typedef {Object} GlossaryMatch
 * @property {string} match
 * @property {number} index
 * @property {number} end
 * @property {number} line
 * @property {number} column
 * @property {string} owner
 * @property {string} avoidTerm
 * @property {string} normalized
 * @property {string | null} derivedFrom
 * @property {string} context
 */

/**
 * @typedef {Object} GlossaryMatcher
 * @property {GlossaryRule[]} rules
 * @property {(text: string, options?: { context?: string; exceptions?: GlossaryException[] }) => GlossaryMatch[]} findMatches
 */

const PHRASE_HEAD_DERIVATIONS = new Map([
  ['needs you bubble', { term: 'bubble', forms: ['bubble', 'bubbles'] }],
  ['room buff', { term: 'buff', forms: ['buff', 'buffs'] }],
]);

function normalizePhrase(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ');
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pluralizeWord(word) {
  if (!word) return word;
  const lower = word.toLowerCase();
  if (lower.endsWith('s') && !lower.endsWith('ss')) {
    return word;
  }
  if (/[^aeiou]y$/i.test(word)) {
    return `${word.slice(0, -1)}ies`;
  }
  if (/(?:ss|x|z|ch|sh)$/i.test(word)) {
    return `${word}es`;
  }
  return `${word}s`;
}

function buildSurfaceForms(normalizedPhrase) {
  const words = normalizedPhrase.split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const singular = words.join(' ');
  const lastWord = words[words.length - 1];
  const pluralLast = pluralizeWord(lastWord);
  if (pluralLast.toLowerCase() === lastWord.toLowerCase()) {
    return [singular];
  }
  const plural = [...words.slice(0, -1), pluralLast].join(' ');
  return [singular, plural];
}

function compilePhraseRegExp(phrase) {
  const words = phrase.split(/\s+/).filter(Boolean).map(escapeRegExp);
  if (words.length === 0) {
    return null;
  }
  const body = words.join('\\s+');
  return new RegExp(`(?<![\\p{L}\\p{N}_])(?:${body})(?![\\p{L}\\p{N}_])`, 'giu');
}

function computeLineAndColumn(text, index) {
  let line = 1;
  let lastNewline = -1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      line += 1;
      lastNewline = i;
    }
  }
  return {
    line,
    column: index - lastNewline,
  };
}

function contextMatches(ruleContext, candidateContext) {
  if (!ruleContext) return true;
  const list = Array.isArray(ruleContext) ? ruleContext : [ruleContext];
  return list.some((entry) =>
    entry instanceof RegExp ? entry.test(candidateContext) : candidateContext === entry,
  );
}

function findExceptionSpans(text, exception) {
  const spans = [];
  if (typeof exception.pattern === 'string') {
    if (!exception.pattern) return spans;
    let idx = text.indexOf(exception.pattern);
    while (idx !== -1) {
      spans.push({ start: idx, end: idx + exception.pattern.length });
      idx = text.indexOf(exception.pattern, idx + Math.max(1, exception.pattern.length));
    }
    return spans;
  }
  if (exception.pattern instanceof RegExp) {
    const flags = exception.pattern.flags.includes('g')
      ? exception.pattern.flags
      : `${exception.pattern.flags}g`;
    const re = new RegExp(exception.pattern.source, flags);
    for (const m of text.matchAll(re)) {
      if (m.index === undefined || m[0].length === 0) continue;
      spans.push({ start: m.index, end: m.index + m[0].length });
    }
  }
  return spans;
}

/**
 * Parses `GLOSSARY.md` `_Avoid_:` lines under `**Term**:` owners into surface-form rules.
 * @param {string} glossaryMarkdown
 * @returns {GlossaryRule[]}
 */
export function parseGlossaryAvoidRules(glossaryMarkdown) {
  const normalizedInput = String(glossaryMarkdown ?? '').replace(/\r\n/g, '\n');
  const lines = normalizedInput.split('\n');
  const rules = [];
  const seenKeys = new Set();
  const parsedPhraseMap = new Map();
  let currentOwner = null;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    const ownerMatch = /^\*\*([^*]+)\*\*\s*:/.exec(trimmed);
    if (ownerMatch) {
      currentOwner = normalizePhrase(ownerMatch[1]);
      continue;
    }
    const avoidMatch = /^_Avoid_\s*:\s*(.+)$/.exec(trimmed);
    if (!avoidMatch || !currentOwner) {
      continue;
    }
    const rawItems = avoidMatch[1].split(',');
    for (const rawItem of rawItems) {
      const avoidTerm = normalizePhrase(rawItem);
      if (!avoidTerm) continue;
      const normalized = avoidTerm.toLowerCase();
      const dedupeKey = `${currentOwner}::${normalized}`;
      if (!seenKeys.has(dedupeKey)) {
        seenKeys.add(dedupeKey);
        rules.push({
          owner: currentOwner,
          avoidTerm,
          normalized,
          derivedFrom: null,
          forms: buildSurfaceForms(normalized),
        });
      }
      if (!parsedPhraseMap.has(normalized)) {
        parsedPhraseMap.set(normalized, { owner: currentOwner, avoidTerm });
      }
    }
  }

  for (const [phraseKey, derivation] of PHRASE_HEAD_DERIVATIONS.entries()) {
    const sourceRule = parsedPhraseMap.get(phraseKey);
    if (!sourceRule) continue;
    const dedupeKey = `${sourceRule.owner}::${derivation.term}::derived`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);
    rules.push({
      owner: sourceRule.owner,
      avoidTerm: derivation.term,
      normalized: derivation.term,
      derivedFrom: sourceRule.avoidTerm,
      forms: [...derivation.forms],
    });
  }

  return rules;
}

/**
 * Parses canonical bold `**Owner**:` headings from `GLOSSARY.md`.
 * @param {string} glossaryMarkdown
 * @returns {Set<string>}
 */
function parseGlossaryCanonicalOwners(glossaryMarkdown) {
  const normalizedInput = String(glossaryMarkdown ?? '').replace(/\r\n/g, '\n');
  const owners = new Set();
  for (const rawLine of normalizedInput.split('\n')) {
    const ownerMatch = /^\*\*([^*]+)\*\*\s*:/.exec(rawLine.trim());
    if (ownerMatch) {
      owners.add(normalizePhrase(ownerMatch[1]).toLowerCase());
    }
  }
  return owners;
}

/**
 * Extracts the surrounding local clause boundaries around `[start, end)`.
 * @param {string} input
 * @param {number} start
 * @param {number} end
 * @returns {{ clause: string; relStart: number; relEnd: number }}
 */
function extractLocalClause(input, start, end) {
  let clauseStart = start;
  while (clauseStart > 0) {
    const ch = input[clauseStart - 1];
    if (ch === '\n' || ch === ';' || ch === '!' || ch === '?' || ch === '|') {
      break;
    }
    if (ch === '.' && (clauseStart >= input.length || /\s/.test(input[clauseStart]))) {
      break;
    }
    clauseStart -= 1;
  }

  let clauseEnd = end;
  while (clauseEnd < input.length) {
    const ch = input[clauseEnd];
    if (ch === '\n' || ch === ';' || ch === '!' || ch === '?' || ch === '|') {
      break;
    }
    if (ch === '.' && (clauseEnd + 1 >= input.length || /\s/.test(input[clauseEnd + 1]))) {
      break;
    }
    clauseEnd += 1;
  }

  return {
    clause: input.slice(clauseStart, clauseEnd),
    relStart: start - clauseStart,
    relEnd: end - clauseStart,
  };
}

const SUBJECT_NEGATION_RE = /\b(?:no|neither|never)\s+(?:[a-z0-9-]+\s+){0,2}$/i;

const STATION_DOUBLE_NEGATION_WITHOUT_RE =
  /^\s+(?:(?:that|which)\s+)?(?:(?:is|are|was|were)\s+)?(?:not|never)\s+(?:without|lacking)\b/i;

const STATION_ZERO_SLOT_PATTERNS = [
  /^\s+(?:(?:that|which)\s+)?(?:(?:is|are|was|were)\s+)?(?:without|lacking)\s+(?:(?:a|an|any|no|single|agent|occupancy)\s+)*slots?\b/i,
  /^\s+(?:(?:that|which)\s+)?lacks?\s+(?:(?:a|an|any|single|agent|occupancy)\s+)*slots?\b/i,
  /^\s+(?:(?:that|which)\s+)?(?:with|having|containing|hosting|holding|including|providing|has|have|contains?|hosts?|holds?|includes?|provides?)\s+(?:no|zero|0|not\s+(?:even\s+)?(?:a\s+single|a|an|any|one))\s+(?:(?:agent|occupancy)\s+)*slots?\b/i,
  /^\s+(?:(?:that|which)\s+)?(?:do(?:es)?\s+not|don['’]t|doesn['’]t|cannot|can['’]t|never)\s+(?:have|contain|host|hold|include|provide)\s+(?:(?:a|an|any|even\s+one|a\s+single|single|agent|occupancy)\s+)*slots?\b/i,
];

const PROP_POSITIVE_SLOT_RE =
  /^\s+(?:(?:that|which)\s+)?(?:with|containing|contains?|hosting|hosts?|having|has|have|holding|holds?|including|includes?|providing|provides?)\s+(?:(?:a|an|the|its|their|one|two|three|four|five|six|seven|eight|nine|ten|[1-9]\d*|multiple|several|some|many|both|shared|dedicated|active|open|available|coordinated|primary|partner|collaboration|agent|occupancy)\s+){0,3}slots?\b/i;

/**
 * Checks whether a canonical-owner cross-avoid token (`station` <-> `prop`) is directly
 * mislabeling the opposite domain concept within the same noun phrase, Slot modifier, or copular clause.
 * @param {string} input
 * @param {{ start: number; end: number; rule: GlossaryRule }} cand
 * @returns {boolean}
 */
function isReciprocalCanonicalMisuse(input, cand) {
  const { clause, relStart, relEnd } = extractLocalClause(input, cand.start, cand.end);
  const before = clause.slice(0, relStart).replace(/[*`]+$/g, '');
  const after = clause.slice(relEnd).replace(/^[*`]+/g, '');
  const subjectNegated = SUBJECT_NEGATION_RE.test(before);

  if (cand.rule.normalized === 'station') {
    if (
      /(?:^|[^\p{L}\p{N}_])(?:floor[- ]lamp|potted[- ]plant|lamp|plant|decorative|prop)[\s-]+$/iu.test(
        before,
      )
    ) {
      return true;
    }
    if (
      !subjectNegated &&
      !STATION_DOUBLE_NEGATION_WITHOUT_RE.test(after) &&
      STATION_ZERO_SLOT_PATTERNS.some((re) => re.test(after))
    ) {
      return true;
    }
    if (
      /(?:^|[^\p{L}\p{N}_])(?:floor[- ]lamps?|potted[- ]plants?|props?)\s+(?:is|are|as)\s+(?:(?:a|an|the)\s+)?$/iu.test(
        before,
      )
    ) {
      return true;
    }
    return false;
  }

  if (cand.rule.normalized === 'prop') {
    if (
      /(?:^|[^\p{L}\p{N}_])(?:desk|workstation|command|spec|design|build|qa|lounge|collaboration|occupancy)[\s-]+$/iu.test(
        before,
      )
    ) {
      return true;
    }
    if (!subjectNegated && (PROP_POSITIVE_SLOT_RE.test(after) || /^\s+slots?\b/i.test(after))) {
      return true;
    }
    if (
      /(?:^|[^\p{L}\p{N}_])(?:stations?|desks?|workstations?)\s+(?:is|are|as)\s+(?:(?:a|an|the)\s+)?$/iu.test(
        before,
      )
    ) {
      return true;
    }
    return false;
  }

  return true;
}

/**
 * Builds a longest-first, Unicode-word-boundary glossary matcher from `GLOSSARY.md` text.
 * @param {string} glossaryMarkdown
 * @returns {GlossaryMatcher}
 */
export function createGlossaryMatcher(glossaryMarkdown) {
  const canonicalOwners = parseGlossaryCanonicalOwners(glossaryMarkdown);
  const rules = parseGlossaryAvoidRules(glossaryMarkdown);
  const reciprocalAvoidTerms = new Set();
  for (const rule of rules) {
    const ownerLower = rule.owner.toLowerCase();
    if (!canonicalOwners.has(rule.normalized)) continue;
    const isMutual = rules.some(
      (other) => other.owner.toLowerCase() === rule.normalized && other.normalized === ownerLower,
    );
    if (isMutual) {
      reciprocalAvoidTerms.add(rule.normalized);
    }
  }
  /** @type {Array<{ form: string; length: number; regex: RegExp; rule: GlossaryRule }>} */
  const compiledForms = [];
  const seenCompiled = new Set();

  for (const rule of rules) {
    for (const form of rule.forms) {
      const formKey = form.toLowerCase();
      if (seenCompiled.has(formKey)) continue;
      const regex = compilePhraseRegExp(formKey);
      if (!regex) continue;
      seenCompiled.add(formKey);
      compiledForms.push({
        form: formKey,
        length: formKey.length,
        regex,
        rule,
      });
    }
  }

  compiledForms.sort((a, b) => b.length - a.length || a.form.localeCompare(b.form));

  /**
   * @param {string} text
   * @param {{ context?: string; exceptions?: GlossaryException[] }} [options]
   * @returns {GlossaryMatch[]}
   */
  function findMatches(text, options = {}) {
    const input = String(text ?? '');
    if (!input) return [];
    const context = options.context ?? '';
    const exceptions = Array.isArray(options.exceptions) ? options.exceptions : [];

    /** @type {Array<{ start: number; end: number; match: string; rule: GlossaryRule }>} */
    const candidates = [];
    for (const compiled of compiledForms) {
      compiled.regex.lastIndex = 0;
      for (const m of input.matchAll(compiled.regex)) {
        const start = m.index ?? 0;
        const end = start + m[0].length;
        if (end <= start) continue;
        candidates.push({
          start,
          end,
          match: m[0],
          rule: compiled.rule,
        });
      }
    }

    candidates.sort(
      (a, b) =>
        a.start - b.start ||
        b.end - b.start - (a.end - a.start) ||
        a.rule.normalized.localeCompare(b.rule.normalized),
    );

    /** @type {Array<{ start: number; end: number }>} */
    const occupied = [];
    /** @type {Array<{ start: number; end: number; match: string; rule: GlossaryRule }>} */
    const nonOverlapping = [];
    for (const cand of candidates) {
      const overlaps = occupied.some(
        (span) => cand.start < span.end && cand.end > span.start,
      );
      if (overlaps) continue;
      occupied.push({ start: cand.start, end: cand.end });
      nonOverlapping.push(cand);
    }

    const exceptionSpanCache = new Map();
    const violations = [];

    for (const cand of nonOverlapping) {
      if (
        reciprocalAvoidTerms.has(cand.rule.normalized) &&
        !isReciprocalCanonicalMisuse(input, cand)
      ) {
        continue;
      }

      let exempted = false;
      for (let i = 0; i < exceptions.length; i++) {
        const ex = exceptions[i];
        if (!ex || typeof ex !== 'object') continue;
        if (String(ex.term ?? '').toLowerCase() !== cand.rule.normalized) continue;
        if (!contextMatches(ex.contexts, context)) continue;

        let spans = exceptionSpanCache.get(i);
        if (!spans) {
          spans = findExceptionSpans(input, ex);
          exceptionSpanCache.set(i, spans);
        }
        if (spans.some((s) => s.start <= cand.start && s.end >= cand.end)) {
          exempted = true;
          break;
        }
      }
      if (exempted) continue;

      const { line, column } = computeLineAndColumn(input, cand.start);
      violations.push({
        match: cand.match,
        index: cand.start,
        end: cand.end,
        line,
        column,
        owner: cand.rule.owner,
        avoidTerm: cand.rule.avoidTerm,
        normalized: cand.rule.normalized,
        derivedFrom: cand.rule.derivedFrom,
        context,
      });
    }

    return violations;
  }

  return {
    rules,
    findMatches,
  };
}
