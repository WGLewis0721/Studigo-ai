import assert from "node:assert/strict";
import test from "node:test";
import { keyText, mathKeys, pressKey } from "./math-keys";

const key = (name: string) => mathKeys(null).find((item) => item.name === name)!;

test("a minus is a sign at the start of a line and a subtraction in the middle of one", () => {
  assert.equal(keyText(key("minus"), ""), "−");
  assert.equal(keyText(key("minus"), "2x + 3 = 7\n"), "−");
  assert.equal(keyText(key("minus"), "3 × "), "−");
  assert.equal(keyText(key("minus"), "5"), " − ");
  assert.equal(keyText(key("plus"), "5 "), "+ ");
});

test("a key types where the cursor is, over what is selected", () => {
  assert.deepEqual(pressKey(key("equals"), "2x + 3", 6, 6), { value: "2x + 3 = ", at: 9 });
  assert.deepEqual(pressKey(key("parentheses"), "3", 1, 1), { value: "3()", at: 2 });
  assert.deepEqual(pressKey(key("fraction bar"), "1 2", 1, 2), { value: "1/2", at: 2 });
});

test("an equation gets its own letter", () => {
  assert.equal(mathKeys("n")[0]!.insert, "n");
  assert.equal(mathKeys("n").length, mathKeys(null).length);
});
