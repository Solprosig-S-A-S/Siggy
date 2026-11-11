// Static guard for a runtime failure TypeScript does not detect: nested or
// conditional React hooks. Limited to the technical UI changed in this module.
const fs = require("node:fs"),
  path = require("node:path"),
  ts = require("typescript"),
  assert = require("node:assert/strict");
const hooks = new Set([
  "useState",
  "useEffect",
  "useLayoutEffect",
  "useMemo",
  "useCallback",
  "useRef",
  "useReducer",
  "useContext",
  "useTechnicalCollection",
  "useTechnicalDialog",
  "useTechnicalFormDraft",
]);
function inspect(source, filename) {
  const tree = ts.createSourceFile(
      filename,
      source,
      ts.ScriptTarget.Latest,
      true,
      filename.endsWith("tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    ),
    failures = [];
  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      hooks.has(
        ts.isPropertyAccessExpression(node.expression)
          ? node.expression.name.text
          : node.expression.getText(tree),
      )
    ) {
      let parent = node.parent,
        conditional = false;
      while (parent && !ts.isFunctionLike(parent)) {
        if (
          ts.isIfStatement(parent) ||
          ts.isConditionalExpression(parent) ||
          ts.isIterationStatement(parent, false) ||
          ts.isSwitchStatement(parent)
        )
          conditional = true;
        parent = parent.parent;
      }
      const name =
        parent?.name?.getText(tree) ||
        (parent && ts.isVariableDeclaration(parent.parent)
          ? parent.parent.name.getText(tree)
          : "");
      if (conditional || !name || !/^([A-Z]|use[A-Z])/.test(name))
        failures.push(
          `${filename}:${tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1}`,
        );
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return failures;
}
assert.equal(
  inspect(
    "function Broken(){useEffect(()=>{useEffect(()=>{},[])},[]);return null}",
    "fixture.tsx",
  ).length,
  1,
  "Nested hooks must be detected",
);
assert.equal(
  inspect("function Working(){useEffect(()=>{},[]);return null}", "fixture.tsx")
    .length,
  0,
);
function files(dir) {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((item) =>
      item.isDirectory()
        ? files(path.join(dir, item.name))
        : /\.tsx?$/.test(item.name)
          ? [path.join(dir, item.name)]
          : [],
    );
}
const paths = files("src/components/technical"),
  failures = paths.flatMap((file) =>
    inspect(fs.readFileSync(file, "utf8"), file),
  );
if (failures.length) {
  console.error("Invalid hook placement:\n" + failures.join("\n"));
  process.exitCode = 1;
} else
  console.log(
    `Technical UI hook checks passed (${paths.length} files). Browser layout and interaction are not exercised.`,
  );
