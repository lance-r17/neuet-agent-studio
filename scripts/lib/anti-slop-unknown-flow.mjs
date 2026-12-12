import ts from 'typescript';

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

function isUnknownTypeNode(typeNode) {
  if (!typeNode) return false;
  if (typeNode.kind === ts.SyntaxKind.UnknownKeyword) return true;
  if (
    ts.isTypeReferenceNode(typeNode) &&
    ts.isIdentifier(typeNode.typeName) &&
    typeNode.typeName.text === 'Promise' &&
    typeNode.typeArguments?.length === 1
  ) {
    return typeNode.typeArguments[0].kind === ts.SyntaxKind.UnknownKeyword;
  }
  if (ts.isUnionTypeNode(typeNode)) {
    return typeNode.types.some((t) => isUnknownTypeNode(t));
  }
  return false;
}

function extractNarrowedVarsFromGuard(condExpr, positive) {
  const narrowed = new Set();
  const expr = unwrapParens(condExpr);
  if (!expr) return narrowed;

  if (ts.isPrefixUnaryExpression(expr) && expr.operator === ts.SyntaxKind.ExclamationToken) {
    return extractNarrowedVarsFromGuard(expr.operand, !positive);
  }

  if (ts.isBinaryExpression(expr)) {
    const op = expr.operatorToken.kind;
    if ((positive && op === ts.SyntaxKind.AmpersandAmpersandToken) || (!positive && op === ts.SyntaxKind.BarBarToken)) {
      for (const v of extractNarrowedVarsFromGuard(expr.left, positive)) narrowed.add(v);
      for (const v of extractNarrowedVarsFromGuard(expr.right, positive)) narrowed.add(v);
      return narrowed;
    }

    const eqPositive =
      op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.EqualsEqualsToken;
    const eqNegative =
      op === ts.SyntaxKind.ExclamationEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsToken;

    if ((positive && eqPositive) || (!positive && eqNegative)) {
      const left = unwrapParens(expr.left);
      const right = unwrapParens(expr.right);
      if (left && ts.isTypeOfExpression(left)) {
        const inner = unwrapParens(left.expression);
        if (inner && ts.isIdentifier(inner)) narrowed.add(inner.text);
      } else if (right && ts.isTypeOfExpression(right)) {
        const inner = unwrapParens(right.expression);
        if (inner && ts.isIdentifier(inner)) narrowed.add(inner.text);
      }
      if (
        left &&
        ts.isIdentifier(left) &&
        right &&
        (right.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(right) && right.text === 'undefined'))
      ) {
        narrowed.add(left.text);
      }
    }

    if (positive && op === ts.SyntaxKind.InstanceOfKeyword) {
      const left = unwrapParens(expr.left);
      if (left && ts.isIdentifier(left)) narrowed.add(left.text);
    }
    if (positive && op === ts.SyntaxKind.InKeyword) {
      const right = unwrapParens(expr.right);
      if (right && ts.isIdentifier(right)) narrowed.add(right.text);
    }
  }

  if (positive && ts.isCallExpression(expr)) {
    const callee = unwrapParens(expr.expression);
    if (
      callee &&
      ts.isPropertyAccessExpression(callee) &&
      ts.isIdentifier(callee.expression) &&
      callee.expression.text === 'Array' &&
      callee.name.text === 'isArray' &&
      expr.arguments.length === 1
    ) {
      const arg = unwrapParens(expr.arguments[0]);
      if (arg && ts.isIdentifier(arg)) narrowed.add(arg.text);
    }
    if (callee && ts.isIdentifier(callee) && /^is[A-Z]/.test(callee.text) && expr.arguments.length >= 1) {
      const lastArg = unwrapParens(expr.arguments[expr.arguments.length - 1]);
      const firstArg = unwrapParens(expr.arguments[0]);
      if (firstArg && ts.isIdentifier(firstArg)) narrowed.add(firstArg.text);
      if (lastArg && ts.isIdentifier(lastArg)) narrowed.add(lastArg.text);
    }
  }

  return narrowed;
}

function stmtAlwaysExits(stmt) {
  if (ts.isReturnStatement(stmt) || ts.isThrowStatement(stmt)) return true;
  if (ts.isBlock(stmt)) {
    return stmt.statements.some((s) => stmtAlwaysExits(s));
  }
  return false;
}

function exprIsDirectUnknownSource(expr) {
  const e = unwrapParens(expr);
  if (!e) return false;
  if (ts.isAwaitExpression(e)) return exprIsDirectUnknownSource(e.expression);
  if (isAssertionNode(e) && e.type.kind === ts.SyntaxKind.UnknownKeyword) return true;
  if (ts.isCallExpression(e)) {
    const callee = unwrapParens(e.expression);
    if (
      callee &&
      ts.isPropertyAccessExpression(callee) &&
      ts.isIdentifier(callee.expression) &&
      callee.expression.text === 'JSON' &&
      callee.name.text === 'parse'
    ) {
      return true;
    }
    if (callee && ts.isPropertyAccessExpression(callee) && callee.name.text === 'json') {
      return true;
    }
  }
  return false;
}

function collectModuleExportsAndCallables(sf) {
  const importedNames = new Set();
  const topLevelFns = new Map();
  const topLevelVarCallables = new Map();
  const exportedFns = [];

  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt) && stmt.importClause) {
      const c = stmt.importClause;
      if (c.name) importedNames.add(c.name.text);
      if (c.namedBindings) {
        if (ts.isNamespaceImport(c.namedBindings)) {
          importedNames.add(c.namedBindings.name.text);
        } else if (ts.isNamedImports(c.namedBindings)) {
          for (const el of c.namedBindings.elements) {
            importedNames.add(el.name.text);
          }
        }
      }
    } else if (ts.isFunctionDeclaration(stmt)) {
      const isExported = Boolean(stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
      if (stmt.name) topLevelFns.set(stmt.name.text, stmt);
      if (isExported && stmt.body) {
        exportedFns.push({ name: stmt.name?.text ?? 'default', fn: stmt, hasDeclType: Boolean(stmt.type) });
      }
    } else if (ts.isVariableStatement(stmt)) {
      const isExported = Boolean(stmt.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || !decl.initializer) continue;
        const init = unwrapParens(decl.initializer);
        if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) {
          topLevelVarCallables.set(decl.name.text, { decl, fn: init });
          if (isExported) {
            exportedFns.push({
              name: decl.name.text,
              fn: init,
              hasDeclType: Boolean(decl.type || init.type),
            });
          }
        }
      }
    }
  }

  for (const stmt of sf.statements) {
    if (ts.isExportAssignment(stmt) && !stmt.isExportEquals) {
      const expr = unwrapParens(stmt.expression);
      if (expr && ts.isIdentifier(expr)) {
        const fnDecl = topLevelFns.get(expr.text);
        if (fnDecl?.body) exportedFns.push({ name: expr.text, fn: fnDecl, hasDeclType: Boolean(fnDecl.type) });
        const varFn = topLevelVarCallables.get(expr.text);
        if (varFn) exportedFns.push({ name: expr.text, fn: varFn.fn, hasDeclType: Boolean(varFn.decl.type || varFn.fn.type) });
      } else if (expr && (ts.isArrowFunction(expr) || ts.isFunctionExpression(expr))) {
        exportedFns.push({ name: 'default', fn: expr, hasDeclType: Boolean(expr.type) });
      }
    } else if (ts.isExportDeclaration(stmt) && !stmt.moduleSpecifier && stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
      for (const el of stmt.exportClause.elements) {
        const localName = (el.propertyName ?? el.name).text;
        const fnDecl = topLevelFns.get(localName);
        if (fnDecl?.body) exportedFns.push({ name: el.name.text, fn: fnDecl, hasDeclType: Boolean(fnDecl.type) });
        const varFn = topLevelVarCallables.get(localName);
        if (varFn) exportedFns.push({ name: el.name.text, fn: varFn.fn, hasDeclType: Boolean(varFn.decl.type || varFn.fn.type) });
      }
    }
  }

  return { importedNames, topLevelFns, topLevelVarCallables, exportedFns };
}

function checkFunctionUnknownLeak(fn, moduleInfo, seenFns = new Set()) {
  if (!fn || seenFns.has(fn)) return false;
  seenFns.add(fn);

  const initialUnknown = new Set();
  for (const param of fn.parameters ?? []) {
    if (ts.isIdentifier(param.name) && isUnknownTypeNode(param.type)) {
      initialUnknown.add(param.name.text);
    }
  }

  const localUnknownCallables = new Set();
  const isExprUnknown = (expr, unknownVars) => {
    const e = unwrapParens(expr);
    if (!e) return false;
    if (ts.isAwaitExpression(e)) return isExprUnknown(e.expression, unknownVars);
    if (ts.isIdentifier(e)) return unknownVars.has(e.text);
    if (exprIsDirectUnknownSource(e)) return true;
    if (ts.isConditionalExpression(e)) {
      const trueNarrow = extractNarrowedVarsFromGuard(e.condition, true);
      const falseNarrow = extractNarrowedVarsFromGuard(e.condition, false);
      const trueEnv = new Set([...unknownVars].filter((v) => !trueNarrow.has(v)));
      const falseEnv = new Set([...unknownVars].filter((v) => !falseNarrow.has(v)));
      return isExprUnknown(e.whenTrue, trueEnv) || isExprUnknown(e.whenFalse, falseEnv);
    }
    if (ts.isBinaryExpression(e)) {
      const op = e.operatorToken.kind;
      if (op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.BarBarToken) {
        return isExprUnknown(e.left, unknownVars) || isExprUnknown(e.right, unknownVars);
      }
      if (op === ts.SyntaxKind.AmpersandAmpersandToken) {
        return isExprUnknown(e.right, unknownVars);
      }
    }
    if (ts.isCallExpression(e)) {
      const callee = unwrapParens(e.expression);
      if (callee && ts.isIdentifier(callee)) {
        if (localUnknownCallables.has(callee.text)) return true;
        const topDecl = moduleInfo.topLevelFns.get(callee.text);
        if (topDecl) {
          if (topDecl.type ? isUnknownTypeNode(topDecl.type) : checkFunctionUnknownLeak(topDecl, moduleInfo, seenFns)) {
            return true;
          }
        }
        const topVar = moduleInfo.topLevelVarCallables.get(callee.text);
        if (topVar) {
          const explicitType = topVar.fn.type ?? (ts.isFunctionTypeNode(topVar.decl.type) ? topVar.decl.type.type : undefined);
          if (explicitType ? isUnknownTypeNode(explicitType) : !topVar.decl.type && checkFunctionUnknownLeak(topVar.fn, moduleInfo, seenFns)) {
            return true;
          }
        }
        if (moduleInfo.importedNames.has(callee.text)) {
          return true;
        }
      }
    }
    return false;
  };

  if (fn.body && !ts.isBlock(fn.body)) {
    return isExprUnknown(fn.body, initialUnknown);
  }
  if (!fn.body) return false;

  for (const stmt of fn.body.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      if (stmt.type ? isUnknownTypeNode(stmt.type) : checkFunctionUnknownLeak(stmt, moduleInfo, seenFns)) {
        localUnknownCallables.add(stmt.name.text);
      }
    }
  }

  let leakedAt = null;
  function scanStmtList(statements, unknownVars) {
    const env = new Set(unknownVars);
    for (const stmt of statements) {
      if (leakedAt) return;
      if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) {
          if (!ts.isIdentifier(decl.name)) continue;
          const name = decl.name.text;
          if (decl.type) {
            if (isUnknownTypeNode(decl.type)) env.add(name);
            else env.delete(name);
          } else if (decl.initializer && isExprUnknown(decl.initializer, env)) {
            env.add(name);
          } else {
            env.delete(name);
          }
        }
      } else if (ts.isExpressionStatement(stmt)) {
        const ex = unwrapParens(stmt.expression);
        if (ex && ts.isBinaryExpression(ex) && ex.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isIdentifier(ex.left)) {
          if (isExprUnknown(ex.right, env)) env.add(ex.left.text);
          else env.delete(ex.left.text);
        }
      } else if (ts.isReturnStatement(stmt) && stmt.expression) {
        if (isExprUnknown(stmt.expression, env)) {
          leakedAt = stmt;
          return;
        }
      } else if (ts.isIfStatement(stmt)) {
        const thenNarrow = extractNarrowedVarsFromGuard(stmt.expression, true);
        const elseNarrow = extractNarrowedVarsFromGuard(stmt.expression, false);
        const thenEnv = new Set([...env].filter((v) => !thenNarrow.has(v)));
        const elseEnv = new Set([...env].filter((v) => !elseNarrow.has(v)));
        scanStmt(stmt.thenStatement, thenEnv);
        if (stmt.elseStatement) {
          scanStmt(stmt.elseStatement, elseEnv);
        } else if (stmtAlwaysExits(stmt.thenStatement)) {
          for (const narrowed of elseNarrow) env.delete(narrowed);
        }
      } else if (ts.isBlock(stmt)) {
        scanStmtList(stmt.statements, env);
      } else if (ts.isTryStatement(stmt)) {
        scanStmtList(stmt.tryBlock.statements, env);
        if (stmt.catchClause) scanStmtList(stmt.catchClause.block.statements, env);
        if (stmt.finallyBlock) scanStmtList(stmt.finallyBlock.statements, env);
      } else if (
        ts.isForStatement(stmt) ||
        ts.isForInStatement(stmt) ||
        ts.isForOfStatement(stmt) ||
        ts.isWhileStatement(stmt) ||
        ts.isDoStatement(stmt)
      ) {
        scanStmt(stmt.statement, env);
      }
    }
  }

  function scanStmt(stmt, env) {
    if (ts.isBlock(stmt)) scanStmtList(stmt.statements, env);
    else scanStmtList([stmt], env);
  }

  scanStmtList(fn.body.statements, initialUnknown);
  return leakedAt;
}

/**
 * Checks exported TypeScript functions/callables for unannotated `unknown` return leakage.
 * @param {ts.SourceFile} sf
 * @param {string} normalizedPath
 */
export function findUnknownExportReturnFindings(sf, normalizedPath) {
  const findings = [];
  const moduleInfo = collectModuleExportsAndCallables(sf);
  for (const exp of moduleInfo.exportedFns) {
    if (exp.hasDeclType) continue;
    const leakNode = checkFunctionUnknownLeak(exp.fn, moduleInfo);
    if (leakNode) {
      const anchorNode = typeof leakNode === 'object' ? leakNode : exp.fn;
      const { line, character } = sf.getLineAndCharacterOfPosition(anchorNode.getStart(sf));
      findings.push({
        file: normalizedPath,
        line: line + 1,
        col: character + 1,
        rule: 'anti-slop/no-unknown-export-return',
        message: `Exported function \`${exp.name}\` leaks an unnarrowed \`unknown\` return value without an explicit return type annotation.`,
      });
    }
  }
  return findings;
}
