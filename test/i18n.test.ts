import assert from "node:assert/strict";
import test from "node:test";

import I18n = require("../src/modules/i18n");

test("placeholders containing regular-expression characters are replaced literally", () => {
  const i18n = new I18n();
  i18n.translations = {
    greeting: "Hello {{user.name}}, you have {{count+}} items ({{a|b}})",
    plain: "Value: {{value}}",
  };
  assert.equal(
    i18n.t("greeting", { "a|b": "either", "count+": 3, "user.name": "Ada" }),
    "Hello Ada, you have 3 items (either)"
  );
  assert.equal(i18n.t("plain", { value: "$& and $1" }), "Value: $& and $1");
});

test("a regex-special placeholder never matches other placeholder text", () => {
  const i18n = new I18n();
  i18n.translations = { message: "{{a.b}} {{axb}}" };
  assert.equal(i18n.t("message", { "a.b": "dot" }), "dot {{axb}}");
});
