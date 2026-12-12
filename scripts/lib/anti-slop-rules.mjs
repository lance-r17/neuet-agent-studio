import ts from 'typescript';
import { findUnknownExportReturnFindings } from './anti-slop-unknown-flow.mjs';

const COMMENT_PREFIX_RE = /^\s*SAFETY\s*:/;
const LEAF_SKIP_KINDS = new Set([
  ts.SyntaxKind.Identifier,
  ts.SyntaxKind.StringLiteral,
  ts.SyntaxKind.NumericLiteral,
  ts.SyntaxKind.NoSubstitutionTemplateLiteral,
  ts.SyntaxKind.BigIntLiteral,
  ts.SyntaxKind.RegularExpressionLiteral,
  ts.SyntaxKind.TrueKeyword,
  ts.SyntaxKind.FalseKeyword,
  ts.SyntaxKind.NullKeyword,
  ts.SyntaxKind.ThisKeyword,
  ts.SyntaxKind.SuperKeyword,
  ts.SyntaxKind.StringKeyword,
  ts.SyntaxKind.NumberKeyword,
  ts.SyntaxKind.BooleanKeyword,
  ts.SyntaxKind.VoidKeyword,
  ts.SyntaxKind.AnyKeyword,
  ts.SyntaxKind.UnknownKeyword,
  ts.SyntaxKind.NeverKeyword,
  ts.SyntaxKind.UndefinedKeyword,
  ts.SyntaxKind.ObjectKeyword,
  ts.SyntaxKind.SymbolKeyword,
  ts.SyntaxKind.BigIntKeyword,
  ts.SyntaxKind.ExportKeyword,
  ts.SyntaxKind.DefaultKeyword,
  ts.SyntaxKind.AsyncKeyword,
  ts.SyntaxKind.ReadonlyKeyword,
  ts.SyntaxKind.PrivateKeyword,
  ts.SyntaxKind.PublicKeyword,
  ts.SyntaxKind.ProtectedKeyword,
]);

function compareCodePoint(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function sortFindings(findings) {
  return [...findings].sort(
    (a, b) =>
      compareCodePoint(a.file, b.file) ||
      a.line - b.line ||
      a.col - b.col ||
      compareCodePoint(a.rule, b.rule) ||
      compareCodePoint(a.message, b.message),
  );
}

function getLoc(sf, pos) {
  const { line, character } = sf.getLineAndCharacterOfPosition(pos);
  return { line: line + 1, col: character + 1 };
}

function unwrapParens(node) {
  let cur = node;
  while (cur && ts.isParenthesizedExpression(cur)) {
    cur = cur.expression;
  }
  return cur;
}

function isAssertionNode(node) {
  return Boolean(node && (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)));
}

function isConstAssertion(node) {
  if (!isAssertionNode(node)) return false;
  return (
    ts.isTypeReferenceNode(node.type) &&
    ts.isIdentifier(node.type.typeName) &&
    node.type.typeName.text === 'const'
  );
}

function isEscapeTypeNode(typeNode) {
  return (
    Boolean(typeNode) &&
    (typeNode.kind === ts.SyntaxKind.AnyKeyword || typeNode.kind === ts.SyntaxKind.UnknownKeyword)
  );
}

function extractSafetyCommentText(rawComment) {
  if (rawComment.startsWith('//')) {
    return rawComment.slice(2);
  }
  if (rawComment.startsWith('/*')) {
    return rawComment
      .slice(2, -2)
      .split('\n')
      .map((line) => line.replace(/^\s*\*\s?/, ''))
      .join(' ')
      .trim();
  }
  return '';
}

function isValidSafetyComment(rawComment) {
  const body = extractSafetyCommentText(rawComment);
  const match = COMMENT_PREFIX_RE.exec(body);
  if (!match) return false;
  return body.slice(match[0].length).trim().length > 0;
}

function collectPrecedingCommentRanges(sourceText, rangePos, tokenStart) {
  const byPos = new Map();
  for (const cr of ts.getTrailingCommentRanges(sourceText, rangePos) ?? []) {
    if (cr.end <= tokenStart) byPos.set(cr.pos, cr);
  }
  for (const cr of ts.getLeadingCommentRanges(sourceText, rangePos) ?? []) {
    if (cr.end <= tokenStart) byPos.set(cr.pos, cr);
  }
  return [...byPos.values()].sort((a, b) => a.pos - b.pos);
}

function findAdjacentSafetyComment(sourceText, rangePos, tokenStart, targetEnd) {
  const ranges = collectPrecedingCommentRanges(sourceText, rangePos, tokenStart);
  for (let i = ranges.length - 1; i >= 0; i--) {
    const cr = ranges[i];
    const nextBoundary = i + 1 < ranges.length ? ranges[i + 1].pos : tokenStart;
    const gap = sourceText.slice(cr.end, nextBoundary);
    if (/\r?\n[ \t]*\r?\n/.test(gap)) {
      break;
    }
    if (isValidSafetyComment(sourceText.slice(cr.pos, cr.end))) {
      return { pos: cr.pos, end: cr.end };
    }
  }
  if (targetEnd !== undefined) {
    const trailing = ts.getTrailingCommentRanges(sourceText, targetEnd) ?? [];
    for (const cr of trailing) {
      if (/\r?\n/.test(sourceText.slice(targetEnd, cr.pos))) break;
      if (isValidSafetyComment(sourceText.slice(cr.pos, cr.end))) {
        return { pos: cr.pos, end: cr.end };
      }
    }
  }
  return null;
}

function findEnclosingSafetyComment(sf, sourceText, assertionNode, consumedCommentStarts) {
  const tryRange = (rangePos, tokenStart, targetEnd) => {
    const found = findAdjacentSafetyComment(sourceText, rangePos, tokenStart, targetEnd);
    if (!found || consumedCommentStarts.has(found.pos)) return null;
    consumedCommentStarts.add(found.pos);
    return found;
  };

  let direct = tryRange(
    assertionNode.getFullStart(),
    assertionNode.getStart(sf),
    ts.isAsExpression(assertionNode) ? assertionNode.expression.end : undefined,
  );
  if (direct) return true;

  const inner = unwrapParens(assertionNode.expression);
  if (inner) {
    direct = tryRange(inner.getFullStart(), inner.getStart(sf), assertionNode.expression.end);
    if (direct) return true;
  }

  let cur = assertionNode.parent;
  while (cur) {
    if (
      ts.isSourceFile(cur) ||
      ts.isBlock(cur) ||
      ts.isFunctionLike(cur) ||
      ts.isCaseClause(cur) ||
      ts.isDefaultClause(cur)
    ) {
      break;
    }
    const isStatementOwner =
      ts.isVariableStatement(cur) ||
      ts.isPropertyDeclaration(cur) ||
      ts.isReturnStatement(cur) ||
      ts.isExpressionStatement(cur) ||
      ts.isThrowStatement(cur) ||
      ts.isIfStatement(cur) ||
      ts.isForOfStatement(cur) ||
      ts.isForInStatement(cur) ||
      ts.isSwitchStatement(cur);
    const isExprOwner =
      isStatementOwner ||
      ts.isParenthesizedExpression(cur) ||
      ts.isPropertyAssignment(cur) ||
      ts.isShorthandPropertyAssignment(cur) ||
      ts.isJsxAttribute(cur) ||
      ts.isJsxExpression(cur);

    if (isExprOwner) {
      const found = tryRange(cur.getFullStart(), cur.getStart(sf), undefined);
      if (found) return true;
      if (isStatementOwner) break;
    }
    if (
      ts.isCallExpression(cur) &&
      cur.arguments.some((arg) => arg === assertionNode || arg === assertionNode.parent)
    ) {
      const found = tryRange(assertionNode.getFullStart(), assertionNode.getStart(sf), undefined);
      if (found) return true;
    }
    cur = cur.parent;
  }
  return false;
}

function normalizeMemberExpr(sf, expr) {
  const node = unwrapParens(expr);
  if (!node) return null;
  if (ts.isIdentifier(node)) return `id:${node.text}`;
  if (node.kind === ts.SyntaxKind.ThisKeyword) return 'this';
  if (ts.isPropertyAccessExpression(node)) {
    const base = normalizeMemberExpr(sf, node.expression);
    return base ? `${base}.${node.name.text}` : null;
  }
  if (ts.isElementAccessExpression(node)) {
    const base = normalizeMemberExpr(sf, node.expression);
    const arg = unwrapParens(node.argumentExpression);
    if (!base || !arg) return null;
    if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) {
      return `${base}.${arg.text}`;
    }
    if (ts.isIdentifier(arg)) return `${base}[id:${arg.text}]`;
    if (ts.isNumericLiteral(arg)) return `${base}[num:${arg.text}]`;
    return `${base}[${arg.getText(sf).replace(/\s+/g, '')}]`;
  }
  return null;
}

function getPropertyAccessName(node) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node)) {
    const arg = unwrapParens(node.argumentExpression);
    if (arg && (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg))) {
      return arg.text;
    }
  }
  return null;
}

function isGlobalConsoleLogCall(callExpr, shadowedConsole) {
  if (shadowedConsole) return false;
  const callee = unwrapParens(callExpr.expression);
  if (!callee) return false;

  const isConsoleReceiver = (recv) => {
    const r = unwrapParens(recv);
    if (!r) return false;
    if (ts.isIdentifier(r) && r.text === 'console') return true;
    return Boolean(
      ts.isPropertyAccessExpression(r) &&
        ts.isIdentifier(r.expression) &&
        (r.expression.text === 'globalThis' || r.expression.text === 'window') &&
        r.name.text === 'console',
    );
  };

  if (getPropertyAccessName(callee) === 'log' && isConsoleReceiver(callee.expression)) {
    return true;
  }
  const outerMethod = getPropertyAccessName(callee);
  return Boolean(
    (outerMethod === 'call' || outerMethod === 'apply') &&
      getPropertyAccessName(callee.expression) === 'log' &&
      isConsoleReceiver(callee.expression.expression),
  );
}

function isSwallowedReturnExpr(expr) {
  const inner = unwrapParens(expr);
  if (!inner) return true;
  return (ts.isIdentifier(inner) && inner.text === 'undefined') || ts.isVoidExpression(inner);
}

function isSwallowOnlyBlock(block) {
  const stmts = block.statements.filter((s) => !ts.isEmptyStatement(s));
  if (stmts.length === 0) return true;
  if (stmts.length === 1) {
    const only = stmts[0];
    if (ts.isReturnStatement(only) && isSwallowedReturnExpr(only.expression)) return true;
    if (ts.isContinueStatement(only) || ts.isBreakStatement(only)) return true;
  }
  return false;
}

function isSimpleArrowVoidExpr(expr) {
  const inner = unwrapParens(expr);
  if (!inner) return false;
  return (ts.isIdentifier(inner) && inner.text === 'undefined') || ts.isVoidExpression(inner);
}

function collectReactBindings(sf) {
  const reactNamespaces = new Set();
  const useEffectNames = new Set();
  const useStateNames = new Set();

  for (const stmt of sf.statements) {
    if (!ts.isImportDeclaration(stmt) || !stmt.importClause) continue;
    if (!ts.isStringLiteral(stmt.moduleSpecifier) || stmt.moduleSpecifier.text !== 'react') continue;
    const clause = stmt.importClause;
    if (clause.name) reactNamespaces.add(clause.name.text);
    if (clause.namedBindings) {
      if (ts.isNamespaceImport(clause.namedBindings)) {
        reactNamespaces.add(clause.namedBindings.name.text);
      } else if (ts.isNamedImports(clause.namedBindings)) {
        for (const el of clause.namedBindings.elements) {
          const orig = (el.propertyName ?? el.name).text;
          const local = el.name.text;
          if (orig === 'useEffect') useEffectNames.add(local);
          if (orig === 'useState') useStateNames.add(local);
        }
      }
    }
  }

  return {
    hasReactImport: reactNamespaces.size > 0 || useEffectNames.size > 0 || useStateNames.size > 0,
    reactNamespaces,
    useEffectNames,
    useStateNames,
  };
}

function matchesReactHookCall(calleeExpr, hookName, directNames, namespaces) {
  const expr = unwrapParens(calleeExpr);
  if (!expr) return false;
  if (ts.isIdentifier(expr)) return directNames.has(expr.text);
  return Boolean(
    ts.isPropertyAccessExpression(expr) &&
      ts.isIdentifier(expr.expression) &&
      namespaces.has(expr.expression.text) &&
      expr.name.text === hookName,
  );
}

function collectLocalUseStateSetters(fnBody, reactBindings) {
  const setters = new Set();
  const localEffectNames = new Set(reactBindings.useEffectNames);
  const localStateNames = new Set(reactBindings.useStateNames);

  function scanDecls(node) {
    if (LEAF_SKIP_KINDS.has(node.kind)) return;
    if (ts.isFunctionLike(node) && node !== fnBody.parent) return;
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const init = unwrapParens(node.initializer);
      if (init && ts.isIdentifier(init) && reactBindings.reactNamespaces.has(init.text) && ts.isObjectBindingPattern(node.name)) {
        for (const el of node.name.elements) {
          const prop = el.propertyName && ts.isIdentifier(el.propertyName)
            ? el.propertyName.text
            : ts.isIdentifier(el.name)
              ? el.name.text
              : '';
          if (prop === 'useEffect' && ts.isIdentifier(el.name)) localEffectNames.add(el.name.text);
          if (prop === 'useState' && ts.isIdentifier(el.name)) localStateNames.add(el.name.text);
        }
      }
      if (
        ts.isArrayBindingPattern(node.name) &&
        node.name.elements.length >= 2 &&
        init &&
        ts.isCallExpression(init) &&
        matchesReactHookCall(init.expression, 'useState', localStateNames, reactBindings.reactNamespaces)
      ) {
        const setterEl = node.name.elements[1];
        if (setterEl && ts.isBindingElement(setterEl) && ts.isIdentifier(setterEl.name)) {
          setters.add(setterEl.name.text);
        }
      }
    }
    ts.forEachChild(node, scanDecls);
  }

  scanDecls(fnBody);
  return { setters, localEffectNames };
}

function exprDirectlyCallsSetter(expr, setters) {
  const inner = unwrapParens(expr);
  if (!inner) return false;
  if (ts.isCallExpression(inner)) {
    const callee = unwrapParens(inner.expression);
    if (callee && ts.isIdentifier(callee) && setters.has(callee.text)) return true;
  }
  if (ts.isConditionalExpression(inner)) {
    return (
      exprDirectlyCallsSetter(inner.whenTrue, setters) &&
      exprDirectlyCallsSetter(inner.whenFalse, setters)
    );
  }
  if (ts.isBinaryExpression(inner)) {
    return exprDirectlyCallsSetter(inner.left, setters);
  }
  return false;
}

function analyzeEffectStatement(stmt, setters) {
  if (ts.isReturnStatement(stmt) || ts.isThrowStatement(stmt)) return 'exits';
  if (ts.isBlock(stmt)) return analyzeEffectStatementList(stmt.statements, setters);
  if (ts.isExpressionStatement(stmt)) {
    return exprDirectlyCallsSetter(stmt.expression, setters) ? 'calls' : 'neutral';
  }
  if (ts.isIfStatement(stmt)) {
    const thenOutcome = analyzeEffectStatement(stmt.thenStatement, setters);
    if (stmt.elseStatement) {
      const elseOutcome = analyzeEffectStatement(stmt.elseStatement, setters);
      if (thenOutcome === 'calls' && elseOutcome === 'calls') return 'calls';
      if (thenOutcome === 'exits' || elseOutcome === 'exits') return 'exits';
      return 'neutral';
    }
    return thenOutcome === 'exits' ? 'exits' : 'neutral';
  }
  if (ts.isTryStatement(stmt)) {
    const tryOutcome = analyzeEffectStatement(stmt.tryBlock, setters);
    if (tryOutcome === 'calls') return 'calls';
    if (stmt.finallyBlock) return analyzeEffectStatement(stmt.finallyBlock, setters);
  }
  return 'neutral';
}

function analyzeEffectStatementList(statements, setters) {
  for (const stmt of statements) {
    if (ts.isEmptyStatement(stmt)) continue;
    const outcome = analyzeEffectStatement(stmt, setters);
    if (outcome === 'calls' || outcome === 'exits') return outcome;
  }
  return 'neutral';
}

function effectCallbackAlwaysSetsState(callbackNode, setters) {
  if (setters.size === 0) return false;
  if (!ts.isArrowFunction(callbackNode) && !ts.isFunctionExpression(callbackNode)) return false;
  if (!ts.isBlock(callbackNode.body)) return exprDirectlyCallsSetter(callbackNode.body, setters);
  return analyzeEffectStatementList(callbackNode.body.statements, setters) === 'calls';
}

/**
 * Runs single-pass bounded TypeScript AST anti-slop rules on one file without a semantic Program.
 * @param {{ relPath: string; sourceText: string }} input
 */
export function analyzeSourceText({ relPath, sourceText }) {
  const normalizedPath = relPath.split('\\').join('/');
  const isTs = normalizedPath.endsWith('.ts') || normalizedPath.endsWith('.tsx');
  const scriptKind = normalizedPath.endsWith('.tsx')
    ? ts.ScriptKind.TSX
    : normalizedPath.endsWith('.ts')
      ? ts.ScriptKind.TS
      : ts.ScriptKind.JS;

  const sf = ts.createSourceFile(normalizedPath, sourceText, ts.ScriptTarget.Latest, true, scriptKind);
  const findings = [];

  if (Array.isArray(sf.parseDiagnostics) && sf.parseDiagnostics.length > 0) {
    for (const diag of sf.parseDiagnostics) {
      const loc = getLoc(sf, diag.start ?? 0);
      findings.push({
        file: normalizedPath,
        line: loc.line,
        col: loc.col,
        rule: 'anti-slop/parse-error',
        message: ts.flattenDiagnosticMessageText(diag.messageText, ' '),
      });
    }
  }

  const reactBindings = collectReactBindings(sf);
  const isRuntimePath = normalizedPath.startsWith('apps/') || normalizedPath.startsWith('packages/');
  const consumedSafetyCommentStarts = new Set();
  const flaggedAssertions = new Set();

  let inLoop = false;
  let shadowedConsole = false;
  let escapeVars = new Set();
  let effectSetters = new Set();
  let localEffectNames = reactBindings.useEffectNames;

  function visit(node) {
    if (LEAF_SKIP_KINDS.has(node.kind)) return;

    const isScopeNode = ts.isBlock(node) || ts.isFunctionLike(node);
    const entersLoop =
      ts.isForStatement(node) ||
      ts.isForInStatement(node) ||
      ts.isForOfStatement(node) ||
      ts.isWhileStatement(node) ||
      ts.isDoStatement(node);

    let prevInLoop;
    let prevShadowedConsole;
    let prevEscapeVars;
    let prevEffectSetters;
    let prevLocalEffectNames;

    if (isScopeNode) {
      prevInLoop = inLoop;
      prevShadowedConsole = shadowedConsole;
      prevEscapeVars = escapeVars;
      prevEffectSetters = effectSetters;
      prevLocalEffectNames = localEffectNames;
      if (escapeVars.size > 0) {
        escapeVars = new Set(escapeVars);
      }
      if (ts.isFunctionLike(node)) {
        inLoop = false;
        for (const p of node.parameters ?? []) {
          if (ts.isIdentifier(p.name) && p.name.text === 'console') {
            shadowedConsole = true;
          }
        }
        if (reactBindings.hasReactImport && node.body) {
          const hookInfo = collectLocalUseStateSetters(node.body, reactBindings);
          effectSetters = hookInfo.setters;
          localEffectNames = hookInfo.localEffectNames;
        }
      }
    } else if (entersLoop) {
      prevInLoop = inLoop;
      inLoop = true;
    }

    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      if (node.name.text === 'console') shadowedConsole = true;
      const init = unwrapParens(node.initializer);
      if (init && isAssertionNode(init) && isEscapeTypeNode(init.type)) {
        escapeVars.add(node.name.text);
      } else if (escapeVars.size > 0) {
        escapeVars.delete(node.name.text);
      }
      if (inLoop && init && (ts.isArrayLiteralExpression(init) || ts.isObjectLiteralExpression(init))) {
        const lhsKey = `id:${node.name.text}`;
        const spreads = ts.isArrayLiteralExpression(init)
          ? init.elements.filter(ts.isSpreadElement).map((el) => el.expression)
          : init.properties.filter(ts.isSpreadAssignment).map((prop) => prop.expression);
        if (spreads.some((sp) => normalizeMemberExpr(sf, sp) === lhsKey)) {
          const loc = getLoc(sf, node.getStart(sf));
          findings.push({
            file: normalizedPath,
            line: loc.line,
            col: loc.col,
            rule: 'anti-slop/no-loop-self-spread',
            message: `Self-spread declaration on \`${node.name.text}\` inside loop is forbidden.`,
          });
        }
      }
    }

    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken
    ) {
      if (ts.isIdentifier(node.left)) {
        const rhsInit = unwrapParens(node.right);
        if (rhsInit && isAssertionNode(rhsInit) && isEscapeTypeNode(rhsInit.type)) {
          escapeVars.add(node.left.text);
        } else if (escapeVars.size > 0) {
          escapeVars.delete(node.left.text);
        }
      }
      if (inLoop) {
        const lhsKey = normalizeMemberExpr(sf, node.left);
        const rhs = unwrapParens(node.right);
        if (lhsKey && rhs && (ts.isArrayLiteralExpression(rhs) || ts.isObjectLiteralExpression(rhs))) {
          const spreads = ts.isArrayLiteralExpression(rhs)
            ? rhs.elements.filter(ts.isSpreadElement).map((el) => el.expression)
            : rhs.properties.filter(ts.isSpreadAssignment).map((prop) => prop.expression);
          if (spreads.some((sp) => normalizeMemberExpr(sf, sp) === lhsKey)) {
            const loc = getLoc(sf, node.getStart(sf));
            findings.push({
              file: normalizedPath,
              line: loc.line,
              col: loc.col,
              rule: 'anti-slop/no-loop-self-spread',
              message: `Self-spread accumulation on \`${node.left.getText(sf)}\` inside loop is forbidden; mutate cleanly or accumulate before spreading.`,
            });
          }
        }
      }
    }

    if (isAssertionNode(node) && !isConstAssertion(node)) {
      const inner = unwrapParens(node.expression);
      const isNestedChain = isAssertionNode(inner) && !isConstAssertion(inner);
      const isDirectEscape = isEscapeTypeNode(node.type);
      const isTempEscapeNarrow = Boolean(inner && ts.isIdentifier(inner) && escapeVars.has(inner.text));
      let parentWrap = node.parent;
      while (parentWrap && ts.isParenthesizedExpression(parentWrap)) {
        parentWrap = parentWrap.parent;
      }
      const isInnerOfOuterAssertion = Boolean(
        parentWrap && isAssertionNode(parentWrap) && !isConstAssertion(parentWrap),
      );

      if (isInnerOfOuterAssertion && !isNestedChain) {
        // Defer reporting to the enclosing outer chained assertion node so chains report once.
      } else if (isNestedChain || isDirectEscape || isTempEscapeNarrow) {
        flaggedAssertions.add(node);
        const loc = getLoc(sf, node.getStart(sf));
        findings.push({
          file: normalizedPath,
          line: loc.line,
          col: loc.col,
          rule: 'anti-slop/no-chained-or-escape-assertion',
          message: isNestedChain
            ? 'Chained type assertion (`x as A as B`) is forbidden.'
            : isTempEscapeNarrow
              ? 'Assertion narrows a temporary variable initialized with `as any`/`as unknown` escape cast.'
              : 'Cast escape (`as any` / `as unknown`) is forbidden.',
        });
      } else if (!flaggedAssertions.has(node)) {
        if (!findEnclosingSafetyComment(sf, sourceText, node, consumedSafetyCommentStarts)) {
          const loc = getLoc(sf, node.getStart(sf));
          findings.push({
            file: normalizedPath,
            line: loc.line,
            col: loc.col,
            rule: 'anti-slop/require-assertion-safety-comment',
            message: 'Non-const type assertion requires an adjacent non-empty `// SAFETY: <invariant>` comment.',
          });
        }
      }
    }

    if (ts.isCatchClause(node) && isSwallowOnlyBlock(node.block)) {
      const loc = getLoc(sf, node.getStart(sf));
      findings.push({
        file: normalizedPath,
        line: loc.line,
        col: loc.col,
        rule: 'anti-slop/no-swallowed-catch',
        message: 'Catch block is empty, comment-only, or swallow-only; encode an explicit fallback, cleanup, retry disposition, or rethrow.',
      });
    }

    if (ts.isCallExpression(node)) {
      const callee = unwrapParens(node.expression);
      if (getPropertyAccessName(callee) === 'catch' && node.arguments.length >= 1) {
        const handler = unwrapParens(node.arguments[0]);
        if (handler && (ts.isArrowFunction(handler) || ts.isFunctionExpression(handler))) {
          const swallowed = ts.isBlock(handler.body)
            ? isSwallowOnlyBlock(handler.body)
            : isSimpleArrowVoidExpr(handler.body);
          if (swallowed) {
            const loc = getLoc(sf, node.getStart(sf));
            findings.push({
              file: normalizedPath,
              line: loc.line,
              col: loc.col,
              rule: 'anti-slop/no-swallowed-catch',
              message: 'Promise `.catch(...)` handler is empty or swallow-only without explicit fallback or cleanup.',
            });
          }
        }
      }

      if (
        reactBindings.hasReactImport &&
        node.arguments.length === 1 &&
        matchesReactHookCall(node.expression, 'useEffect', localEffectNames, reactBindings.reactNamespaces) &&
        effectCallbackAlwaysSetsState(unwrapParens(node.arguments[0]), effectSetters)
      ) {
        const loc = getLoc(sf, node.getStart(sf));
        findings.push({
          file: normalizedPath,
          line: loc.line,
          col: loc.col,
          rule: 'anti-slop/no-unguarded-effect-setter',
          message: '`useEffect` without dependency array unconditionally invokes a `useState` setter.',
        });
      }

      if (isRuntimePath && isGlobalConsoleLogCall(node, shadowedConsole)) {
        const loc = getLoc(sf, node.getStart(sf));
        findings.push({
          file: normalizedPath,
          line: loc.line,
          col: loc.col,
          rule: 'anti-slop/no-runtime-console-log',
          message: '`console.log` is forbidden inside runtime app/package modules.',
        });
      }
    }

    ts.forEachChild(node, visit);

    if (isScopeNode) {
      inLoop = prevInLoop;
      shadowedConsole = prevShadowedConsole;
      escapeVars = prevEscapeVars;
      effectSetters = prevEffectSetters;
      localEffectNames = prevLocalEffectNames;
    } else if (entersLoop) {
      inLoop = prevInLoop;
    }
  }

  ts.forEachChild(sf, visit);

  if (isTs) {
    findings.push(...findUnknownExportReturnFindings(sf, normalizedPath));
  }

  return sortFindings(findings);
}
