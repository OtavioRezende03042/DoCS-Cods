"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("a pasta de dados pode ser criada e persistida", () => {
  const tempDir = fs.mkdtempSync(path.join(process.env.TEMP || ".", "vencimentos-"));
  fs.mkdirSync(tempDir, { recursive: true });
  fs.writeFileSync(path.join(tempDir, "persistencia.txt"), "ok");

  assert.equal(fs.readFileSync(path.join(tempDir, "persistencia.txt"), "utf8"), "ok");
  fs.rmSync(tempDir, { recursive: true, force: true });
});
