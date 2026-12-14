import test from "node:test";
import assert from "node:assert/strict";
import {
  INTERVIEWER_EMAIL,
  isInterviewerEmail,
  getAssignedRoleForEmail,
} from "../lib/roles.js";

test("isInterviewerEmail matches designated interviewer case-insensitively", () => {
  assert.equal(isInterviewerEmail(INTERVIEWER_EMAIL), true);
  assert.equal(
    isInterviewerEmail(`  ${INTERVIEWER_EMAIL.toUpperCase()}  `),
    true
  );
  assert.equal(isInterviewerEmail("candidate@example.com"), false);
  assert.equal(isInterviewerEmail(""), false);
  assert.equal(isInterviewerEmail(null), false);
});

test("getAssignedRoleForEmail assigns INTERVIEWER only to designated email", () => {
  assert.equal(getAssignedRoleForEmail(INTERVIEWER_EMAIL), "INTERVIEWER");
  assert.equal(getAssignedRoleForEmail("other@example.com"), "INTERVIEWEE");
  assert.equal(getAssignedRoleForEmail(undefined), "INTERVIEWEE");
});
