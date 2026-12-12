import fs from 'node:fs';
import path from 'node:path';
import { MD, makeIssue } from './factory-check-support.mjs';

const DOC_PROSE_EXCEPTIONS = [
  {
    id: 'doc-sync-script',
    term: 'bot',
    pattern: /(?:bash\s+)?(?:\.\/)?scripts\/sync-nas-bots\.sh/g,
    reason: 'Exact repository sync script filename.',
  },
  {
    id: 'doc-repo-bots-dir',
    term: 'bot',
    pattern: /docs\/factory\/bots(?:\/[^\s`)"',;]+)?/g,
    reason: 'Exact repository directory path for Role adapter charters.',
  },
  {
    id: 'doc-bot-home-path',
    term: 'bot',
    pattern: /~\/\.orca\/bots(?:\/[^\s`)"',;]+)?/g,
    reason: 'Exact Orca host bot storage path.',
  },
  {
    id: 'doc-bot-json',
    term: 'bot',
    pattern: /\bbot\.json\b/g,
    reason: 'Exact Orca host metadata filename.',
  },
  {
    id: 'doc-orca-bot-cli',
    term: 'bot',
    pattern: /(?:(?:"[^"]*orca[^"]*"|\borca)\s+)?\bbot\s+(?:list|chats|memory\s+forget|item\s+(?:add|set|comment|list))[^\n`]*/g,
    reason: 'Exact Orca host CLI command.',
  },
  {
    id: 'doc-bot-role-addr',
    term: 'bot',
    pattern: /\bbot:(?:NAS\s+[A-Za-z]+\s+\([A-Za-z]+\)|<[^>]+>)/g,
    reason: 'Exact Orca orchestration --to bot selector.',
  },
  {
    id: 'doc-bot-item',
    term: 'bot',
    pattern: /\bOrca\s+Bot(?:s)?\b|\bBot\s+Item(?:s)?\b|\bBot\s+Group(?:s)?\b|\bCreate-bot\b|\bNAS\s+Role\s+Bot\b|\bbot-home\b/g,
    reason: 'Orca platform adapter primitive names distinct from Studio Agents.',
  },
  {
    id: 'doc-body-file-flag',
    term: 'file',
    pattern: /--body-file\b/g,
    reason: 'Exact gh CLI flag.',
  },
  {
    id: 'doc-file-line-ref',
    term: 'file',
    pattern: /\bfile:line\b/g,
    reason: 'Standard source location tuple notation.',
  },
  {
    id: 'doc-pnpm-build',
    term: 'build',
    pattern: /\bpnpm\s+build\b/g,
    reason: 'Exact Vite production build verification command.',
  },
  {
    id: 'doc-verify-build-job',
    term: 'build',
    pattern: /\bverify-and-build\b|\bdesktop-build-panel\b|\bbuild-log\b/g,
    reason: 'Exact CI job or DOM/log identifier.',
  },
  {
    id: 'doc-build-noun',
    term: 'build',
    pattern: /\b(?:build\/test|build\s+phase(?:s)?|build\s+step(?:s)?|build\s+artifact|Stage\s+2\s+build|child-worktree\s+build)\b/gi,
    reason: 'Software engineering build phase/config compound phrase.',
  },
  {
    id: 'doc-node-cli-and-path',
    term: 'node',
    pattern: /\bnode\s+scripts\/[A-Za-z0-9_./-]+|\/home\/node(?:\/[^\s`)"',;]+)?/g,
    reason: 'Exact Node.js CLI invocation or container Linux home path.',
  },
  {
    id: 'doc-data-agent-bubble-selector',
    term: 'bubble',
    pattern: /\[data-agent-bubble\]/g,
    reason: 'Exact existing DOM data attribute selector in IsoCanvas.',
  },
  {
    id: 'doc-user-stories',
    term: 'user',
    pattern: /\buser-facing\b/gi,
    reason: 'Explicit compound adjective for end-user impact.',
  },
  {
    id: 'doc-map-word',
    term: 'map',
    pattern: /\bQuick\s+Map\b|\bRecord<[A-Za-z0-9_]+,\s*[A-Za-z0-9_]+>\b/g,
    reason: 'Index heading or TypeScript Record mapping.',
  },
  {
    id: 'doc-quoted-anti-example',
    term: 'bot',
    pattern: /\b(?:avoid|never(?:\s+(?:use|say|write|call|invent))?|forbid(?:s|den)?|reject(?:s)?|legacy)\s+["'`][^"'`\n]+["'`]/gi,
    reason: 'Explicitly quoted negative anti-example or legacy literal.',
  },
  {
    id: 'doc-quoted-anti-example-worker',
    term: 'worker',
    pattern: /\b(?:avoid|never(?:\s+(?:use|say|write|call|invent))?|forbid(?:s|den)?|reject(?:s)?|legacy)\s+["'`][^"'`\n]+["'`]/gi,
    reason: 'Explicitly quoted negative anti-example or legacy literal.',
  },
  {
    id: 'doc-quoted-anti-example-file',
    term: 'file',
    pattern: /\b(?:avoid|never(?:\s+(?:use|say|write|call|invent))?|forbid(?:s|den)?|reject(?:s)?|legacy)\s+["'`][^"'`\n]+["'`]/gi,
    reason: 'Explicitly quoted negative anti-example or legacy literal.',
  },
  {
    id: 'doc-quoted-anti-example-user',
    term: 'user',
    pattern: /\b(?:avoid|never(?:\s+(?:use|say|write|call|invent))?|forbid(?:s|den)?|reject(?:s)?|legacy)\s+["'`][^"'`\n]+["'`]/gi,
    reason: 'Explicitly quoted negative anti-example or legacy literal.',
  },
  {
    id: 'doc-quoted-anti-example-desk-group',
    term: 'desk group',
    pattern: /\b(?:avoid|never(?:\s+(?:use|say|write|call|invent))?|forbid(?:s|den)?|reject(?:s)?|legacy)\s+["'`][^"'`\n]+["'`]/gi,
    reason: 'Explicitly quoted negative anti-example or legacy literal.',
  },
  {
    id: 'doc-quoted-anti-example-aura',
    term: 'aura',
    pattern: /\b(?:avoid|never(?:\s+(?:use|say|write|call|invent))?|forbid(?:s|den)?|reject(?:s)?|legacy)\s+["'`][^"'`\n]+["'`]/gi,
    reason: 'Explicitly quoted negative anti-example or legacy literal.',
  },
  {
    id: 'doc-quoted-anti-example-brief',
    term: 'brief',
    pattern: /\b(?:avoid|never(?:\s+(?:use|say|write|call|invent))?|forbid(?:s|den)?|reject(?:s)?|legacy)\s+["'`][^"'`\n]+["'`]/gi,
    reason: 'Explicitly quoted negative anti-example or legacy literal.',
  },
  {
    id: 'doc-quoted-anti-example-artifact',
    term: 'artifact',
    pattern: /\bupload-pages-artifact\b|\bPages\s+artifact\b/g,
    reason: 'Exact GitHub Actions Pages artifact action/step name.',
  },
  {
    id: 'doc-ci-workflow-phrase',
    term: 'ci workflow',
    pattern: /\bCI\s+workflow\b/g,
    reason: 'Explicit GitHub Actions workflow reference.',
  },
  {
    id: 'doc-orca-worker-cli',
    term: 'worker',
    pattern: /\bworker-start\b|\bworker_done\b|\bchild-worktree\s+worker(?:s)?\b|\bworktree\s+worker(?:s)?\b|\borca\s+worker(?:s)?\b/gi,
    reason: 'Exact Orca orchestration child-worktree worker CLI primitive.',
  },
  {
    id: 'doc-source-file-noun',
    term: 'file',
    pattern: /\b(?:Markdown\s+file(?:s)?|source\s+file(?:s)?|config\s+file(?:s)?|skill\s+file(?:s)?|trace\s+file(?:s)?|JSONL\s+file(?:s)?|template\s+file(?:s)?|scratch\s+file(?:s)?)\b/gi,
    reason: 'Exact filesystem/code artifact noun (distinct from Studio Dossier).',
  },
];

export function getInlineVisibleText(inlineToken, { includeCode = true, preserveRawBackticks = false } = {}) {
  const children = inlineToken?.children;
  if (!children || children.length === 0) {
    return inlineToken?.content ?? '';
  }
  let out = '';
  for (const child of children) {
    if (child.type === 'text') {
      out += child.content;
    } else if (child.type === 'code_inline') {
      if (!includeCode) {
        out += ' ';
      } else if (preserveRawBackticks) {
        out += `\`${child.content}\``;
      } else {
        out += child.content;
      }
    } else if (child.type === 'softbreak' || child.type === 'hardbreak') {
      out += '\n';
    } else if (child.type === 'html_inline' && !includeCode) {
      const nlCount = (child.content.match(/\n/g) ?? []).length;
      if (nlCount > 0) {
        out += '\n'.repeat(nlCount);
      }
    }
  }
  return out;
}

function getInlineRawHtml(inlineToken) {
  const children = inlineToken?.children;
  if (!children || children.length === 0) {
    return inlineToken?.content ?? '';
  }
  let out = '';
  for (const child of children) {
    if (child.type === 'html_inline' && !child.content.trim().startsWith('<!--')) {
      out += child.content;
    }
  }
  return out;
}

export function extractAstTable(tokens, tableOpenIndex) {
  const headers = [];
  const rows = [];
  let currentRow = [];
  let inHead = false;
  let inBody = false;

  for (let i = tableOpenIndex + 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'table_close') {
      return { headers, rows, endIndex: i };
    }
    if (tok.type === 'thead_open') inHead = true;
    else if (tok.type === 'thead_close') inHead = false;
    else if (tok.type === 'tbody_open') inBody = true;
    else if (tok.type === 'tbody_close') inBody = false;
    else if (tok.type === 'tr_open') currentRow = [];
    else if (tok.type === 'tr_close' && inBody) rows.push(currentRow);
    else if (tok.type === 'th_open' && inHead && tokens[i + 1]?.type === 'inline') {
      headers.push(getInlineVisibleText(tokens[i + 1], { includeCode: true }).trim());
      i += 1;
    } else if (tok.type === 'td_open' && inBody && tokens[i + 1]?.type === 'inline') {
      const inlineTok = tokens[i + 1];
      currentRow.push({
        text: getInlineVisibleText(inlineTok, { includeCode: true }).trim(),
        rawHtml: getInlineRawHtml(inlineTok),
      });
      i += 1;
    }
  }

  return { headers, rows, endIndex: tokens.length - 1 };
}

export function parseTemplateAst(markdownText, lineOffset = 0, parentTopHeading = null) {
  const normalized = String(markdownText ?? '').replace(/\r\n/g, '\n');
  const tokens = MD.parse(normalized, {});
  const allSections = [];
  const jsonlBlocks = [];

  let currentTopSection = parentTopHeading ?? '';
  let activeSection = null;
  let pendingListItem = false;

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.type === 'heading_open' && tokens[i + 1]?.type === 'inline') {
      const level = Number(tok.tag.slice(1));
      const text = getInlineVisibleText(tokens[i + 1], { includeCode: true }).trim();
      const line = (tok.map ? tok.map[0] : 0) + lineOffset + 1;
      if (parentTopHeading === null && level === 2) {
        currentTopSection = text;
      }
      activeSection = {
        level,
        text,
        line,
        parentTopSection: parentTopHeading ?? currentTopSection,
        bodyParts: [],
        bodyText: '',
        tables: [],
        hasChecklistItem: false,
      };
      allSections.push(activeSection);
      pendingListItem = false;
      i += 1;
      continue;
    }

    if (tok.type === 'table_open') {
      const table = extractAstTable(tokens, i);
      if (activeSection) {
        activeSection.tables.push({ headers: table.headers, rows: table.rows });
      }
      i = table.endIndex;
      continue;
    }

    if (tok.type === 'list_item_open') {
      pendingListItem = true;
      continue;
    }
    if (tok.type === 'list_item_close') {
      pendingListItem = false;
      continue;
    }

    if (tok.type === 'inline') {
      const visible = getInlineVisibleText(tok, { includeCode: true });
      if (activeSection) {
        activeSection.bodyParts.push(visible);
        if (pendingListItem && /^\[\s*[xX ]?\s*\]/.test(visible.trim())) {
          activeSection.hasChecklistItem = true;
        }
      }
      pendingListItem = false;
      continue;
    }

    if (tok.type === 'fence') {
      const lang = tok.info.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
      const fenceStartLine = (tok.map ? tok.map[0] + 1 : 0) + lineOffset + 1;
      if (lang === 'jsonl') {
        jsonlBlocks.push({ startLine: fenceStartLine, text: tok.content });
      } else if (lang === 'markdown' || lang === 'md') {
        const inner = parseTemplateAst(
          tok.content,
          fenceStartLine - 1,
          parentTopHeading ?? currentTopSection,
        );
        allSections.push(...inner.allSections);
        jsonlBlocks.push(...inner.jsonlBlocks);
      }
    }
  }

  for (const sec of allSections) {
    if (!sec.bodyText && sec.bodyParts.length > 0) {
      sec.bodyText = sec.bodyParts.join('\n');
    }
  }

  return { allSections, jsonlBlocks };
}

export function checkTemplateHeading(
  relPath,
  parsed,
  headingRe,
  rule,
  message,
  bodyCheck = null,
  errors,
  parentRe = null,
) {
  const found = parsed.allSections.find(
    (sec) =>
      headingRe.test(sec.text) &&
      (!parentRe || parentRe.test(sec.parentTopSection ?? '')),
  );
  if (!found) {
    errors.push(makeIssue(relPath, 1, 'heading', rule, message));
    return null;
  }
  if (bodyCheck && !bodyCheck(found)) {
    errors.push(
      makeIssue(
        relPath,
        found.line,
        'section-body',
        `${rule}-body`,
        `${message} (missing required structured elements inside section).`,
      ),
    );
  }
  return found;
}

function collectActiveFactoryMarkdownFiles(repoRoot) {
  const candidates = [
    'docs/factory/README.md',
    'docs/factory/schemas/dossier.template.md',
    'docs/factory/schemas/field-report.template.md',
  ];

  const dirGroups = [
    'docs/factory/core',
    'docs/factory/adapters/nas-web',
    'docs/factory/skills',
    'docs/factory/bots',
  ];

  function walk(absDir) {
    if (!fs.existsSync(absDir)) return;
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const abs = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        walk(abs);
      } else if (entry.name.endsWith('.md')) {
        candidates.push(path.relative(repoRoot, abs).split(path.sep).join('/'));
      }
    }
  }

  for (const relDir of dirGroups) {
    walk(path.join(repoRoot, relDir));
  }

  return Array.from(new Set(candidates)).sort();
}

function validateRelativeLinks(repoRoot, relPath, tokens, errors) {
  const absDir = path.dirname(path.join(repoRoot, relPath));

  for (const tok of tokens) {
    if (tok.type !== 'inline' || !tok.children) continue;
    const baseLine = (tok.map ? tok.map[0] : 0) + 1;
    for (const child of tok.children) {
      if (child.type !== 'link_open') continue;
      const href = (child.attrGet('href') ?? '').trim();
      if (
        !href ||
        /^(?:https?:|mailto:|#)/i.test(href) ||
        href.includes('<') ||
        /%3c/i.test(href)
      ) {
        continue;
      }
      const rawFilePart = href.split('#')[0];
      if (!rawFilePart || rawFilePart.startsWith('/workspaces/')) continue;
      let decodedPart = rawFilePart;
      try {
        decodedPart = decodeURIComponent(rawFilePart);
      } catch {
        decodedPart = rawFilePart;
      }
      const resolved = path.resolve(absDir, decodedPart);
      if (!fs.existsSync(resolved)) {
        errors.push(
          makeIssue(
            relPath,
            baseLine,
            'link',
            'broken-relative-link',
            `Broken relative link "${href}" (resolved to ${path.relative(repoRoot, resolved)}).`,
          ),
        );
      }
    }
  }
}

function isGlossaryAvoidDefinitionLine(lineTokens) {
  let idx = 0;
  while (idx < lineTokens.length && lineTokens[idx].type === 'text' && !lineTokens[idx].content.trim()) {
    idx += 1;
  }
  const open = lineTokens[idx];
  const label = lineTokens[idx + 1];
  const close = lineTokens[idx + 2];
  const rest = lineTokens[idx + 3];
  return Boolean(
    open?.type === 'em_open' &&
      open.markup === '_' &&
      label?.type === 'text' &&
      /^Avoid$/i.test(label.content.trim()) &&
      close?.type === 'em_close' &&
      rest?.type === 'text' &&
      /^\s*:/.test(rest.content),
  );
}

function getGlossaryProseOmittingAvoidLines(inlineToken) {
  const children = inlineToken?.children;
  if (!children || children.length === 0) {
    return inlineToken?.content ?? '';
  }
  const visualLines = [];
  let current = [];
  for (const child of children) {
    if (child.type === 'softbreak' || child.type === 'hardbreak') {
      visualLines.push({ tokens: current, breakAfter: true });
      current = [];
    } else {
      current.push(child);
    }
  }
  visualLines.push({ tokens: current, breakAfter: false });

  let out = '';
  for (const vLine of visualLines) {
    if (!isGlossaryAvoidDefinitionLine(vLine.tokens)) {
      out += getInlineVisibleText({ children: vLine.tokens }, { includeCode: false });
    }
    if (vLine.breakAfter) {
      out += '\n';
    }
  }
  return out;
}

export function scanAstProseForGlossary(
  repoRoot,
  relPath,
  markdownText,
  glossaryMatcher,
  errors,
  lineOffset = 0,
  options = {},
) {
  const { checkRelativeLinks = true, omitGlossaryAvoidDefinitions = false } = options;
  const tokens = MD.parse(String(markdownText ?? '').replace(/\r\n/g, '\n'), {});
  if (lineOffset === 0 && checkRelativeLinks) {
    validateRelativeLinks(repoRoot, relPath, tokens, errors);
  }

  let inThead = false;
  let inTbody = false;
  let colIndex = -1;
  const avoidCols = new Set();

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (omitGlossaryAvoidDefinitions) {
      if (tok.type === 'table_open' || tok.type === 'table_close') {
        avoidCols.clear();
        inThead = false;
        inTbody = false;
        colIndex = -1;
        continue;
      }
      if (tok.type === 'thead_open') {
        inThead = true;
        continue;
      }
      if (tok.type === 'thead_close') {
        inThead = false;
        continue;
      }
      if (tok.type === 'tbody_open') {
        inTbody = true;
        continue;
      }
      if (tok.type === 'tbody_close') {
        inTbody = false;
        continue;
      }
      if (tok.type === 'tr_open') {
        colIndex = -1;
        continue;
      }
      if (tok.type === 'th_open') {
        colIndex += 1;
        const headerInline = tokens[i + 1];
        if (inThead && headerInline?.type === 'inline') {
          const headerText = getInlineVisibleText(headerInline, { includeCode: false }).trim();
          if (/^avoid$/i.test(headerText)) {
            avoidCols.add(colIndex);
            i += 1;
          }
        }
        continue;
      }
      if (tok.type === 'td_open') {
        colIndex += 1;
        if (inTbody && avoidCols.has(colIndex) && tokens[i + 1]?.type === 'inline') {
          i += 1;
        }
        continue;
      }
    }

    if (tok.type === 'inline') {
      const prose = omitGlossaryAvoidDefinitions
        ? getGlossaryProseOmittingAvoidLines(tok)
        : getInlineVisibleText(tok, { includeCode: false });
      if (!prose.trim()) continue;
      const baseLine = (tok.map ? tok.map[0] : 0) + lineOffset + 1;
      const leaks = glossaryMatcher.findMatches(prose, {
        context: relPath,
        exceptions: DOC_PROSE_EXCEPTIONS,
      });
      for (const leak of leaks) {
        errors.push(
          makeIssue(
            relPath,
            baseLine + leak.line - 1,
            'prose',
            'glossary-avoid-leak',
            `Forbidden glossary synonym "${leak.match}" in ${relPath} (use "${leak.owner}" instead).`,
          ),
        );
      }
    } else if (tok.type === 'fence') {
      const lang = tok.info.trim().split(/\s+/)[0]?.toLowerCase() ?? '';
      if (lang === 'markdown' || lang === 'md') {
        const innerOffset = lineOffset + (tok.map ? tok.map[0] + 1 : 0);
        scanAstProseForGlossary(
          repoRoot,
          relPath,
          tok.content,
          glossaryMatcher,
          errors,
          innerOffset,
          { checkRelativeLinks: false, omitGlossaryAvoidDefinitions },
        );
      }
    }
  }
}

export function validateActiveFactoryDocs(repoRoot, glossaryMatcher) {
  const errors = [];
  const docFiles = collectActiveFactoryMarkdownFiles(repoRoot);

  for (const relPath of docFiles) {
    const text = fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
    scanAstProseForGlossary(repoRoot, relPath, text, glossaryMatcher, errors);
  }

  return { errors, docFilesChecked: docFiles.length };
}
