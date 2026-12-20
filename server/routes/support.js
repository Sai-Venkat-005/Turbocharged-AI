// Customer chat with the support assistant, proxied to support-agent/.
// Mounted at /support/api. The browser sends its session cookie; this router
// signs a short-lived token for the agent and streams its Server-Sent Events
// straight back, so the widget never needs (or sees) a token.
const express = require('express');
const config = require('../config');
const { signToken, customerRef } = require('../lib/support-agent');

const router = express.Router();

router.use((req, res, next) => {
    if (!config.supportEnabled) return res.status(404).json({ error: 'Support chat is not enabled.' });
    next();
});
router.use(express.json({ limit: '8kb' }));

const CONVERSATION_ID = /^[A-Za-z0-9_-]{1,64}$/;
const UNAVAILABLE = 'The assistant is not available right now. Please call 95159 25928 or send us a message.';

// Per-chat-identity rate limit: 20 messages a minute (in memory, per process).
const RATE = { windowMs: 60_000, max: 20 };
const recent = new Map();
function rateLimited(ref) {
    const now = Date.now();
    const hits = (recent.get(ref) || []).filter((t) => now - t < RATE.windowMs);
    hits.push(now);
    recent.set(ref, hits);
    if (recent.size > 5000) for (const [k, v] of recent) if (now - v[v.length - 1] > RATE.windowMs) recent.delete(k);
    return hits.length > RATE.max;
}

router.post('/chat/stream', async (req, res) => {
    // JSON only: a cross-site HTML form cannot send it, which keeps this
    // cookie-authenticated endpoint safe from CSRF.
    if (!req.is('application/json')) return res.status(415).json({ error: 'Expected JSON.' });
    const conversationId = String(req.body.conversation_id || '');
    const message = String(req.body.message || '').trim();
    if (!CONVERSATION_ID.test(conversationId) || !message || message.length > 2000) {
        return res.status(400).json({ error: 'Please type a message (up to 2,000 characters).' });
    }

    const ref = customerRef(req);
    if (rateLimited(ref)) return res.status(429).json({ error: 'You are sending messages too quickly. Please wait a moment.' });

    const abort = new AbortController();
    res.on('close', () => abort.abort());

    let upstream;
    try {
        upstream = await fetch(`${config.supportAgentUrl}/v1/chat/stream`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', Authorization: `Bearer ${signToken(ref)}` },
            body: JSON.stringify({ conversation_id: conversationId, message }),
            signal: abort.signal,
        });
    } catch {
        return res.status(503).json({ error: UNAVAILABLE });
    }
    if (!upstream.ok || !upstream.body) return res.status(502).json({ error: UNAVAILABLE });

    res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no', // tell nginx not to buffer the stream
    });
    try {
        for await (const chunk of upstream.body) res.write(chunk);
    } catch {
        /* client went away or the agent dropped the stream */
    }
    res.end();
});

router.get('/chat/:conversationId/history', async (req, res) => {
    const conversationId = String(req.params.conversationId);
    if (!CONVERSATION_ID.test(conversationId)) return res.status(400).json({ error: 'Bad conversation id.' });
    try {
        const upstream = await fetch(`${config.supportAgentUrl}/v1/chat/${conversationId}/history`, {
            headers: { Authorization: `Bearer ${signToken(customerRef(req))}` },
            signal: AbortSignal.timeout(10000),
        });
        res.status(upstream.status).type('application/json').send(await upstream.text());
    } catch {
        res.status(503).json({ error: UNAVAILABLE });
    }
});

module.exports = router;
