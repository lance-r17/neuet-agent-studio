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

/**
 * Checks whether a canonical-owner cross-avoid token (`station` <-> `prop`) is actually
 * mislabeling the opposite domain concept within its local clause/noun phrase.
 * @param {string} input
 * @param {{ start: number; end: number; rule: GlossaryRule }} cand
 * @returns {boolean}
 */
function isReciprocalCanonicalMisuse(input, cand) {
  const { clause, relStart, relEnd } = extractLocalClause(input, cand.start, cand.end);
  const before = clause.slice(0, relStart);
  const after = clause.slice(relEnd);

  if (cand.rule.normalized === 'station') {
    const preSegments = before.split(
      /(?:,|\b(?:and|or|while|whereas|but|near|next\s+to|beside|by|around|opposite|from|towards?)\b|\bprops?\b)/i,
    );
    const prePhrase = preSegments[preSegments.length - 1] ?? '';
    const postPhrase = after.split(/(?:\b(?:while|whereas|but)\b|\bprops?\b)/i)[0] ?? '';

    if (
      /\b(?:floor\s+lamps?|desk\s+lamps?|lamps?|potted\s+plants?|plants?|decorat(?:ive|ions?)|ornament(?:al|s)?|widgets?|stand-?alone\s+environment\s+objects?|environment\s+objects?)\b/i.test(
        prePhrase,
      )
    ) {
      return true;
    }
    if (/\bprops?\s*$/i.test(before)) {
      return true;
    }
    if (/\bwithout\b[^,;.]{0,40}\bslots?\b/i.test(postPhrase)) {
      return true;
    }
    if (/\b(?:no|zero)\s+(?:agent\s+)?(?:occupancy\s+)?slots?\b/i.test(postPhrase)) {
      return true;
    }
    if (/\bnon-?occupancy\b/i.test(postPhrase)) {
      return true;
    }
    if (/\btoggl(?:e|es|ed|ing|eable)\b[^,;.]{0,30}\bvisual\s+state\b/i.test(postPhrase)) {
      return true;
    }
    if (/\btoggl(?:e|es|ed|ing)\b[^,;.]{0,30}\bvisual\s+state\b/i.test(prePhrase)) {
      return true;
    }
    if (/\btoggl(?:e|es|ed|ing)\b/i.test(prePhrase) && /\bvisual\s+state\b/i.test(postPhrase)) {
      return true;
    }
    if (!/\bnot\s+(?:a\s+)?decorations?\b/i.test(postPhrase) && /\bdecorations?\b/i.test(postPhrase)) {
      return true;
    }
    if (
      /^\s*(?:is|are|as|like|such\s+as|:|—|-)\s+(?:a\s+|an\s+|the\s+)?(?:floor\s+lamps?|desk\s+lamps?|lamps?|potted\s+plants?|plants?|decorat(?:ive|ions?)|props?|widgets?|stand-?alone\s+environment\s+objects?)\b/i.test(
        postPhrase,
      )
    ) {
      return true;
    }
    return false;
  }

  if (cand.rule.normalized === 'prop') {
    const preSegments = before.split(
      /(?:,|\b(?:and|or|while|whereas|but|near|next\s+to|beside|by|around|opposite|from|towards?)\b|\bstations?\b)/i,
    );
    const prePhrase = preSegments[preSegments.length - 1] ?? '';
    const postPhrase = after.split(/(?:\b(?:while|whereas|but)\b|\bstations?\b)/i)[0] ?? '';

    if (
      /\b(?:desks?|workstations?|chairs?|sofas?|roundtables?|pitch\s+boards?|whiteboards?|furniture\s+zones?)\b/i.test(
        prePhrase,
      )
    ) {
      return true;
    }
    if (
      !/\b(?:lamps?|plants?)\b/i.test(prePhrase) &&
      /\b(?:command|spec|design|build|qa|lounge|deep\s+focus|outbox|fuzz\s+rig)\b(?:\s+[\w-]+){0,2}\s*$/i.test(
        prePhrase,
      )
    ) {
      return true;
    }
    if (
      !/\b(?:lamps?|plants?|toggl(?:e|es|ed|ing))\b/i.test(prePhrase) &&
      /\b(?:occup(?:y|ies|ied|ying)|sit(?:s|ting)?|sat|seated|collaborat(?:e|es|ed|ing|ion)|yield(?:s|ed|ing)?\s+space|dock(?:s|ed|ing)?|work(?:s|ing)?\s+at)\b/i.test(
        prePhrase,
      )
    ) {
      return true;
    }
    if (
      !/\b(?:without|no|zero|non-?)\b[^,;.]{0,20}\bslots?\b/i.test(prePhrase) &&
      /\bslots?\b/i.test(prePhrase)
    ) {
      return true;
    }
    if (
      /\b(?:with|hosting|host(?:s)?|contain(?:s|ing)?|has|having)\b[^,;.]{0,40}\bslots?\b/i.test(
        postPhrase,
      ) &&
      !/\bwithout\b[^,;.]{0,20}(?:hosting|having|any)?[^,;.]{0,20}\bslots?\b/i.test(postPhrase)
    ) {
      return true;
    }
    if (/^\s*slots?\b/i.test(postPhrase)) {
      return true;
    }
    if (
      /\b(?:where\s+(?:an?\s+)?agents?\s+(?:sit|occupy|collaborate|work)|occupied\s+by\s+(?:an?\s+)?agents?|for\s+agent\s+collaboration)\b/i.test(
        postPhrase,
      )
    ) {
      return true;
    }
    if (
      /^\s*(?:is|are|as|like|such\s+as|:|—|-)\s+(?:a\s+|an\s+|the\s+)?(?:desks?|workstations?|stations?|furniture\s+zones?)\b/i.test(
        postPhrase,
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
