'use strict';

/*
 * Support chat widget: a floating button that opens a chat with the
 * Turbocharged assistant (support-agent/). Talks only to this site's
 * /support/api/* routes, which add auth and proxy to the agent service.
 *
 * - One conversation per browser tab (sessionStorage); history is reloaded on
 *   every page, so the chat survives navigation and refreshes.
 * - Replies stream token by token over Server-Sent Events read with fetch
 *   (EventSource cannot POST).
 * - After a handoff to a person it polls history every 4 s for staff replies.
 * - Messages are rendered with textContent; only internal links become <a>.
 */
(function () {
    const root = document.getElementById('support-chat');
    if (!root || !window.fetch || !window.TextDecoderStream) return;

    const API = '/support/api';
    const KEY_CONV = 'tc-support-conversation';
    const KEY_OPEN = 'tc-support-open';
    const FALLBACK = 'Sorry, I could not reach the assistant. Please try again, or call 95159 25928.';
    const TOOL_LABELS = {
        get_my_bookings: 'Checking your bookings…',
        get_booking_status: 'Checking your booking…',
        get_service_packages: 'Looking up service prices…',
        find_parts: 'Finding parts that fit…',
        search_help_center: 'Searching our help articles…',
    };
    const signedIn = root.dataset.signedIn === '1';
    const firstName = root.dataset.name || '';
    const contextCar = root.dataset.car || '';
    const contextPart = root.dataset.part || '';
    const mobile = window.matchMedia('(max-width: 767px)');

    const store = {
        get: (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
        set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) { /* private mode */ } },
    };
    const newId = () =>
        (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
    let conversationId = store.get(KEY_CONV);
    if (!conversationId) { conversationId = newId(); store.set(KEY_CONV, conversationId); }

    let messages = []; // { role: 'user' | 'assistant' | 'human_agent' | 'note', text }
    let escalated = false;
    let busy = false;
    let pollTimer = null;
    let unread = false;

    // ---------- DOM ----------

    const el = (tag, cls, attrs) => {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (attrs) Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
        return node;
    };
    const svg = (paths, cls) =>
        `<svg class="${cls || 'size-5'}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
    const ICON = {
        chat: '<path d="M4 5h16v11H8l-4 4z"/><path d="M8 10h8M8 13h5"/>',
        x: '<path d="M6 6l12 12M18 6 6 18"/>',
        send: '<path d="M4 12 20 4l-4 16-4-7z"/><path d="m12 13 8-9"/>',
        reset: '<path d="M4 4v6h6"/><path d="M20 12A8 8 0 0 0 5.3 7.5L4 10m0 4a8 8 0 0 0 14.7 2.5"/>',
    };

    const launcher = el('button', 'on-dark fixed right-4 z-[55] inline-flex items-center gap-2 rounded-full bg-accent px-4 py-3 text-sm font-medium text-snow shadow-[0_12px_32px_-10px_rgba(255,106,43,0.9)] transition hover:bg-accent-600 active:scale-[0.97] bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-6 md:right-6', {
        type: 'button', 'aria-controls': 'support-chat-panel', 'aria-expanded': 'false',
    });
    launcher.innerHTML = `${svg(ICON.chat)}<span>Ask us</span><span data-unread class="absolute -right-0.5 -top-0.5 hidden size-3 rounded-full border-2 border-ink-950 bg-sky-400"></span>`;

    const panel = el('section', 'fixed inset-0 z-[60] hidden flex-col bg-ink-900 md:inset-auto md:bottom-24 md:right-6 md:h-[min(620px,calc(100vh-8rem))] md:w-[400px] md:rounded-2xl md:border md:border-white/10 md:shadow-[0_30px_80px_-20px_rgba(0,0,0,0.7)]', {
        id: 'support-chat-panel', role: 'dialog', 'aria-label': 'Chat with Turbocharged',
    });
    panel.innerHTML = `
        <header class="flex items-center gap-3 border-b border-white/[0.07] px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] md:pt-3">
            <img src="/img/logo-mark.png" alt="" width="32" height="32" class="size-8 rounded-[9px]">
            <div class="min-w-0 flex-1">
                <p class="text-sm font-semibold text-white">Turbocharged Assistant</p>
                <p data-subtitle class="truncate text-xs text-zinc-500"></p>
            </div>
            <button type="button" data-reset class="btn-ghost btn-sm !px-2" aria-label="Start a new chat" title="New chat">${svg(ICON.reset, 'size-4')}</button>
            <button type="button" data-close class="btn-ghost btn-sm !px-2" aria-label="Close chat">${svg(ICON.x, 'size-4')}</button>
        </header>
        <div data-log class="flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite"></div>
        <div data-suggest class="scrollbar-none flex gap-2 overflow-x-auto px-4 pb-2"></div>
        <p data-status class="hidden px-4 pb-1 text-xs text-zinc-500"></p>
        <form data-form class="flex items-end gap-2 border-t border-white/[0.07] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:pb-3">
            <label for="support-chat-input" class="sr-only">Message</label>
            <textarea id="support-chat-input" data-input rows="1" maxlength="2000" placeholder="Ask about prices, parts or your booking…" class="input max-h-32 min-h-[42px] resize-none !py-2.5"></textarea>
            <button type="submit" data-send class="btn-primary !px-3 !py-2.5" aria-label="Send">${svg(ICON.send, 'size-4')}</button>
        </form>
        <p class="px-4 pb-3 text-[10.5px] leading-snug text-zinc-600 md:pb-3">AI assistant: answers can be wrong; prices and fitment are confirmed on the car and part pages. A person can take over any time.</p>`;
    root.append(launcher, panel);

    const $ = (sel) => panel.querySelector(sel);
    const log = $('[data-log]');
    const input = $('[data-input]');
    const statusEl = $('[data-status]');
    const suggestEl = $('[data-suggest]');

    // ---------- rendering ----------

    // [label](/path), bare /cars/... style paths, and **bold**. Only paths on
    // this site become links; anything else stays plain text.
    const TOKEN = /\[([^\]\n]{1,80})\]\((\/[^\s)]*)\)|(^|[\s(])(\/(?:cars|spares|status|pay|account|contact|message|about)\b[^\s),]*)|\*\*([^*\n]+)\*\*/g;
    function richText(node, text, linkCls) {
        let last = 0;
        let m;
        TOKEN.lastIndex = 0;
        while ((m = TOKEN.exec(text))) {
            node.append(text.slice(last, m.index));
            if (m[2]) {
                node.append(link(m[1], m[2], linkCls));
            } else if (m[4]) {
                let path = m[4];
                let tail = '';
                while (/[.!?:;]$/.test(path)) { tail = path.slice(-1) + tail; path = path.slice(0, -1); }
                node.append(m[3], link(path, path, linkCls), tail);
            } else {
                node.append(el('strong', 'font-semibold'));
                node.lastChild.textContent = m[5];
            }
            last = TOKEN.lastIndex;
        }
        node.append(text.slice(last));
    }
    function link(label, href, cls) {
        const a = el('a', cls, { href });
        a.textContent = label;
        return a;
    }

    const BUBBLE = {
        user: 'ml-auto rounded-2xl rounded-br-md bg-accent text-snow on-dark',
        assistant: 'mr-auto rounded-2xl rounded-bl-md border border-white/[0.07] bg-white/[0.04] text-zinc-200',
        human_agent: 'mr-auto rounded-2xl rounded-bl-md border border-accent/30 bg-accent/[0.08] text-white',
    };

    function render() {
        log.textContent = '';
        const intro = {
            role: 'assistant',
            text: `Hi${firstName ? ' ' + firstName : ''}! I'm the Turbocharged assistant. I can give service prices for your car, find parts that fit it, ` +
                (signedIn ? 'check your bookings, ' : 'explain how booking and payment work, ') +
                'or connect you to our team.' +
                (signedIn ? '' : ' Log in at /account if you want me to check a booking.'),
        };
        [intro, ...messages].forEach((m) => {
            if (m.role === 'note') {
                const p = el('p', 'text-center text-xs text-zinc-500');
                p.textContent = m.text;
                log.append(p);
                return;
            }
            const wrap = el('div', `max-w-[85%] w-fit px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-line break-words ${BUBBLE[m.role] || BUBBLE.assistant}`);
            if (m.role === 'human_agent') {
                const who = el('p', 'eyebrow !text-[10px] mb-1 !text-accent-300');
                who.textContent = 'Turbocharged team';
                wrap.append(who);
            }
            if (m.pending && !m.text) {
                wrap.innerHTML = '<span class="inline-flex gap-1 py-1" aria-label="Typing"><span class="size-1.5 animate-bounce rounded-full bg-zinc-500"></span><span class="size-1.5 animate-bounce rounded-full bg-zinc-500 [animation-delay:120ms]"></span><span class="size-1.5 animate-bounce rounded-full bg-zinc-500 [animation-delay:240ms]"></span></span>';
            } else {
                const body = el('div');
                richText(body, m.text, m.role === 'user' ? 'underline' : 'link');
                wrap.append(body);
            }
            log.append(wrap);
        });
        log.scrollTop = log.scrollHeight;
        renderSuggestions();
        $('[data-subtitle]').textContent = escalated
            ? 'Chatting with our support team'
            : 'AI assistant · a person can take over';
    }

    function renderSuggestions() {
        suggestEl.textContent = '';
        if (messages.length || busy) return;
        const items = [];
        if (contextPart) items.push(`Does the ${contextPart} fit my car?`);
        if (contextCar) items.push(`Service prices for the ${contextCar}`, `Parts that fit the ${contextCar}`);
        if (signedIn) items.push('Check my bookings');
        if (!contextCar) items.push('Service price for my car', 'Find a part for my car');
        if (!signedIn) items.push('How do I pay?');
        items.push('Talk to a person');
        items.slice(0, 5).forEach((text) => {
            const b = el('button', 'chip', { type: 'button' });
            b.textContent = text;
            b.addEventListener('click', () => send(text));
            suggestEl.append(b);
        });
    }

    function setStatus(text) {
        statusEl.textContent = text || '';
        statusEl.classList.toggle('hidden', !text);
    }

    function setEscalated(on) {
        escalated = on;
        if (on && !pollTimer) pollTimer = setInterval(poll, 4000);
        if (!on && pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    }

    function setUnread(on) {
        unread = on;
        launcher.querySelector('[data-unread]').classList.toggle('hidden', !on);
    }

    // ---------- open / close ----------

    function open(focus = true) {
        panel.classList.remove('hidden');
        panel.classList.add('flex');
        launcher.classList.add('hidden');
        launcher.setAttribute('aria-expanded', 'true');
        store.set(KEY_OPEN, '1');
        if (mobile.matches) document.body.classList.add('overflow-hidden');
        setUnread(false);
        render();
        if (focus && !mobile.matches) input.focus();
    }
    function close() {
        panel.classList.add('hidden');
        panel.classList.remove('flex');
        launcher.classList.remove('hidden');
        launcher.setAttribute('aria-expanded', 'false');
        store.set(KEY_OPEN, '');
        document.body.classList.remove('overflow-hidden');
        launcher.focus();
    }
    const isOpen = () => !panel.classList.contains('hidden');

    launcher.addEventListener('click', () => open());
    $('[data-close]').addEventListener('click', close);
    panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    // On phones the chat covers the page: following a link should show the page.
    log.addEventListener('click', (e) => {
        if (e.target.closest('a') && mobile.matches) store.set(KEY_OPEN, '');
    });
    $('[data-reset]').addEventListener('click', () => {
        if (busy) return;
        conversationId = newId();
        store.set(KEY_CONV, conversationId);
        messages = [];
        setEscalated(false);
        setStatus('');
        render();
        input.focus();
    });

    // ---------- history ----------

    async function loadHistory() {
        try {
            const r = await fetch(`${API}/chat/${encodeURIComponent(conversationId)}/history`, { credentials: 'same-origin' });
            if (!r.ok) return null;
            return await r.json();
        } catch (e) {
            return null;
        }
    }

    async function poll() {
        if (busy || document.hidden) return;
        const h = await loadHistory();
        if (!h || busy) return;
        const staffBefore = messages.filter((m) => m.role === 'human_agent').length;
        const staffNow = h.messages.filter((m) => m.role === 'human_agent').length;
        if (h.messages.length !== messages.filter((m) => m.role !== 'note').length || staffNow !== staffBefore) {
            messages = h.messages;
            if (staffNow > staffBefore && !isOpen()) setUnread(true);
            if (isOpen()) render();
        }
        setEscalated(h.escalated);
        if (!h.escalated && isOpen()) render();
    }

    // ---------- sending ----------

    async function send(text) {
        text = text.trim();
        if (!text || busy) return;
        busy = true;
        $('[data-send]').disabled = true;
        input.value = '';
        autosize();
        messages.push({ role: 'user', text });
        const reply = { role: 'assistant', text: '', pending: true };
        messages.push(reply);
        setStatus(escalated ? '' : 'Thinking…');
        render();

        const finish = (status) => {
            reply.pending = false;
            const routedToStaff = !reply.text; // no bot reply: the message went to a person
            if (!reply.text) messages.splice(messages.indexOf(reply), 1);
            if (routedToStaff && status && status.awaiting_human) {
                messages.push({ role: 'note', text: 'Sent to our team. They will reply here.' });
            }
        };

        try {
            const r = await fetch(`${API}/chat/stream`, {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
                body: JSON.stringify({ conversation_id: conversationId, message: text }),
            });
            if (!r.ok || !r.body) {
                const j = await r.json().catch(() => ({}));
                reply.text = j.error || FALLBACK;
                finish();
                return;
            }
            const reader = r.body.pipeThrough(new TextDecoderStream()).getReader();
            let buffer = '';
            let doneStatus = null;
            for (;;) {
                const { value, done } = await reader.read();
                if (done) break;
                buffer += value.replace(/\r\n/g, '\n');
                let sep;
                while ((sep = buffer.indexOf('\n\n')) !== -1) {
                    const raw = buffer.slice(0, sep);
                    buffer = buffer.slice(sep + 2);
                    let event = 'message';
                    let data = '';
                    for (const line of raw.split('\n')) {
                        if (line.startsWith('event:')) event = line.slice(6).trim();
                        else if (line.startsWith('data:')) data += line.slice(5).trim();
                    }
                    if (!data) continue;
                    const payload = JSON.parse(data);
                    if (event === 'token') {
                        reply.text += payload.text;
                        reply.pending = false;
                        setStatus('');
                    } else if (event === 'tool') {
                        setStatus(TOOL_LABELS[payload.tools[0]] || 'Looking that up…');
                    } else if (event === 'handoff') {
                        if (reply.text) messages.push({ role: 'assistant', text: payload.text });
                        else reply.text = payload.text;
                        reply.pending = false;
                        setEscalated(true);
                        setStatus('');
                    } else if (event === 'done') {
                        doneStatus = payload;
                        setEscalated(payload.escalated);
                    } else if (event === 'error') {
                        reply.text = payload.text || FALLBACK;
                    }
                    render();
                }
            }
            finish(doneStatus);
        } catch (e) {
            reply.text = reply.text || FALLBACK;
            finish();
        } finally {
            busy = false;
            $('[data-send]').disabled = false;
            setStatus('');
            render();
        }
    }

    const autosize = () => {
        input.style.height = 'auto';
        input.style.height = Math.min(input.scrollHeight, 128) + 'px';
    };
    input.addEventListener('input', autosize);
    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
            e.preventDefault();
            send(input.value);
        }
    });
    $('[data-form]').addEventListener('submit', (e) => {
        e.preventDefault();
        send(input.value);
    });

    // ---------- start ----------

    loadHistory().then((h) => {
        if (h) {
            messages = h.messages;
            setEscalated(h.escalated);
        }
        if (store.get(KEY_OPEN) === '1') open(false);
    });
})();
