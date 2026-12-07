const SITEVERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

// Verifies a Cloudflare Turnstile token server-side.
// Resolves to true only when Cloudflare confirms the token. Throws on network/timeout errors.
const verifyTurnstileToken = async (token, remoteIp) => {
  const body = new URLSearchParams({
    secret: process.env.TURNSTILE_SECRET_KEY,
    response: token,
  });
  if (remoteIp) body.append('remoteip', remoteIp);

  const res = await fetch(SITEVERIFY_URL, {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(10000),
  });
  const data = await res.json();
  return data.success === true;
};

module.exports = { verifyTurnstileToken };
