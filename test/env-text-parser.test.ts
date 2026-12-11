import assert from "node:assert/strict";
import test from "node:test";

import envTextParser = require("../src/modules/env-text-parser");
import { SECRET_KEY_PATTERN } from "../src/modules/secret-creation";

const { parseEnvironmentText } = envTextParser;

const assignments = (source: string) => {
  const parsed = parseEnvironmentText(source);
  assert.deepEqual(parsed.diagnostics, []);
  return parsed.assignments.map(({ key, value }) => [key, value]);
};

test("assignment keys accept the Vault Secret key characters", () => {
  assert.deepEqual(
    assignments(
      "my-token=one\nstripe.key=two\n1PASSWORD=three\n_private.v2-key=four\n"
    ),
    [
      ["my-token", "one"],
      ["stripe.key", "two"],
      ["1PASSWORD", "three"],
      ["_private.v2-key", "four"],
    ]
  );
});

test("the export prefix is stripped without consuming keys that start with export", () => {
  assert.deepEqual(
    assignments(
      "export my-token=one\nexport\tSTRIPE.KEY = two\nexport=three\nexport-key=four\nexported=five\n"
    ),
    [
      ["my-token", "one"],
      ["STRIPE.KEY", "two"],
      ["export", "three"],
      ["export-key", "four"],
      ["exported", "five"],
    ]
  );
});

test("keys outside the Vault Secret key contract remain invalid assignments", () => {
  for (const source of [
    "bad key=value",
    "bad@key=value",
    "=value",
    "ké=value",
  ]) {
    const parsed = parseEnvironmentText(source);
    assert.deepEqual(parsed.assignments, [], source);
    assert.equal(parsed.diagnostics[0]?.code, "invalid_assignment", source);
  }
});

test("every key accepted by the parser satisfies the Vault Secret key pattern", () => {
  const source = "export a.b-c_1=x\nZ=y\n9=z\n";
  for (const [key] of assignments(source)) {
    assert.ok(SECRET_KEY_PATTERN.test(key), key);
  }
});
