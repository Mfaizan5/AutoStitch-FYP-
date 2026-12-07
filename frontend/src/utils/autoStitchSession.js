// AutoStitch Lab ki state ko memory mein rakhta hai, taki customize page se Back karne par
// wahi images, parts aur result wapas dikhein. Page refresh par ye khali ho jati hai.
let session = null;

export function getAutoStitchSession() {
  return session;
}

export function setAutoStitchSession(next) {
  session = next;
}
