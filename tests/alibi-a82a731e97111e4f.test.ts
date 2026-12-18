import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { before, test } from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

let str: (fd: FormData, key: string) => string;

before(() => {
  // Load the private helper from its source without initializing Next.js or the DB.
  const actionsPath = resolve("src/app/actions.ts");
  const source = ts.createSourceFile(actionsPath, readFileSync(actionsPath, "utf8"), ts.ScriptTarget.Latest, true);
  const declaration = source.statements
    .filter(ts.isVariableStatement)
    .flatMap((statement) => [...statement.declarationList.declarations])
    .find(({ name }) => ts.isIdentifier(name) && name.text === "str");
  assert.ok(declaration?.initializer, "expected str in src/app/actions.ts");
  str = runInNewContext(
    ts.transpile(`const ${declaration.getText(source)};\nstr;`),
    {},
    { filename: actionsPath },
  );
});

test("str trims both ends of the first value for the requested key, preserving interior whitespace", () => {
  const fd = new FormData();
  fd.append("company", "\t\u00a0Acme  Labs\n ");
  fd.append("company", "second company");
  fd.append("role", "  Backend\tEngineer\r\n");

  assert.equal(str(fd, "company"), "Acme  Labs");
  assert.equal(str(fd, "role"), "Backend\tEngineer");
});

test("str returns an empty string for missing, empty, and whitespace-only fields", () => {
  const fd = new FormData();
  fd.append("empty", "");
  fd.append("blank", " \t\r\n");

  assert.equal(str(fd, "missing"), "");
  assert.equal(str(fd, "empty"), "");
  assert.equal(str(fd, "blank"), "");
});

test("str returns the string representation of a FormData file entry", () => {
  const fd = new FormData();
  fd.append("attachment", new Blob(["file contents"], { type: "text/plain" }), "notes.txt");

  assert.equal(str(fd, "attachment"), "[object File]");
});
