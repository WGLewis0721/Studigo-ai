import assert from "node:assert/strict";
import test from "node:test";
import { hasPassword, justSignedIn } from "./delete-account";

const NOW = Date.parse("2027-01-05T12:00:00Z");
const who = (providers: string[] | undefined, at?: string) => ({ app_metadata: providers ? { providers } : {}, last_sign_in_at: at });

test("a password is asked for whenever there is one", () => {
  assert.equal(hasPassword(who(["email"])), true);
  assert.equal(hasPassword(who(["google", "email"])), true);
  assert.equal(hasPassword(who(undefined)), true);
  assert.equal(hasPassword(who(["google"])), false);
});

test("without a password only a sign-in from the last few minutes will do", () => {
  assert.equal(justSignedIn(who(["google"], "2027-01-05T11:55:00Z"), NOW), true);
  assert.equal(justSignedIn(who(["google"], "2027-01-05T11:45:00Z"), NOW), false);
  assert.equal(justSignedIn(who(["google"]), NOW), false);
});
