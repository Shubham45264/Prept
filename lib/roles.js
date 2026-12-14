export const INTERVIEWER_EMAIL = "shubhamjamdar1009@gmail.com";

export function isInterviewerEmail(email) {
  return email?.trim().toLowerCase() === INTERVIEWER_EMAIL;
}

export function getAssignedRoleForEmail(email) {
  return isInterviewerEmail(email) ? "INTERVIEWER" : "INTERVIEWEE";
}

