// Glue between this app and the support assistant service (support-agent/).
//
// The browser never talks to the agent directly: customer sessions live in an
// httpOnly cookie, so routes/support.js proxies chat requests and signs a
// short-lived token for each one (the guide's "through your backend" option).
const crypto = require('crypto');
const config = require('../config');

const b64url = (value) => Buffer.from(value).toString('base64url');

// HS256 JWT the agent verifies with the same secret. `sub` is the agent's
// customer id: 'c<customers.id>' for a signed-in customer, 'g<hex>' for a guest.
function signToken(sub, ttlSeconds = 300) {
    const now = Math.floor(Date.now() / 1000);
    const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const payload = b64url(JSON.stringify({ sub, aud: 'support-agent', iat: now, exp: now + ttlSeconds }));
    const sig = crypto.createHmac('sha256', config.supportJwtSecret).update(`${header}.${payload}`).digest('base64url');
    return `${header}.${payload}.${sig}`;
}

// The chat identity for this browser session. Guests get a random id kept in
// their session, so a guest can come back to the same chat until it expires.
function customerRef(req) {
    if (req.session.customer) return `c${req.session.customer.id}`;
    if (!req.session.supportGuest) req.session.supportGuest = crypto.randomBytes(8).toString('hex');
    return `g${req.session.supportGuest}`;
}

const parseCustomerRef = (ref) => {
    const m = /^c(\d+)$/.exec(String(ref));
    return m ? Number(m[1]) : null;
};

// Staff-console call to the agent (X-Agent-Key). Returns { status, body }.
async function agentConsoleRequest(path, { method = 'GET', body } = {}) {
    const res = await fetch(`${config.supportAgentUrl}${path}`, {
        method,
        headers: { 'X-Agent-Key': config.agentConsoleKey, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(120000), // resuming a chat can call the model
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* non-JSON error page */ }
    return { status: res.status, body: json };
}

// Constant-time comparison for shared secrets.
function safeEqual(a, b) {
    const x = Buffer.from(String(a));
    const y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
}

module.exports = { signToken, customerRef, parseCustomerRef, agentConsoleRequest, safeEqual };
