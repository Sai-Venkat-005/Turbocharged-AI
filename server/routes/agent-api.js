// Internal, read-mostly JSON API for the support assistant (support-agent/).
// Mounted at /internal/agent. Every request needs `Authorization: Bearer
// <AGENT_API_TOKEN>`; with no token configured the whole API is switched off.
//
// The agent never touches the database: its tools call these endpoints. The
// only write is opening a support ticket, which is idempotent.
const express = require('express');
const config = require('../config');
const { customers, cars, spares, bookings, supportTickets } = require('../db/models');
const { packagesFor, inr, CATEGORIES } = require('../lib/catalog');
const { searchHelp } = require('../lib/help-center');
const { parseCustomerRef, safeEqual } = require('../lib/support-agent');

const router = express.Router();

router.use((req, res, next) => {
    if (!config.agentApiToken) return res.status(404).json({ error: 'not_enabled' });
    const token = (req.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    if (!safeEqual(token, config.agentApiToken)) return res.status(401).json({ error: 'unauthorized' });
    next();
});
router.use(express.json({ limit: '16kb' }));

const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);

const words = (text) =>
    String(text)
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter(Boolean);

const compact = (text) => String(text).toLowerCase().replace(/[^a-z0-9]+/g, '');

// ---------- Bookings ----------

function bookingOut(b) {
    return {
        id: b.id,
        customer_ref: `c${b.customer_id}`,
        kind: b.kind,
        item: b.kind === 'service' ? `${b.package || ''} service`.trim() : (b.spare_name || 'Spare part (no longer listed)'),
        vehicle: b.car_name || null,
        amount: b.amount != null ? inr(b.amount) : null,
        status: b.status,
        payment_submitted: Boolean(b.transaction_id),
        booked_on: b.created_at,
    };
}

router.get('/customers/:ref/bookings', (req, res) => {
    const id = parseCustomerRef(req.params.ref);
    if (!id || !customers.findById(id)) return res.status(404).json({ error: 'not_a_customer' });
    res.json(bookings.listByCustomer(id).slice(0, 10).map(bookingOut));
});

router.get('/bookings/:id', (req, res) => {
    const booking = bookings.findById(Number(req.params.id));
    if (!booking) return res.status(404).json({ error: 'not_found' });
    res.json(bookingOut(booking));
});

// ---------- Cars & service packages ----------

// Rank available models against free text ("creta", "Maruti Swift",
// "xuv 3xo"). A query word matching the model counts double a brand match;
// when any model matches, brand-only matches are dropped.
function matchCars(query, limit = 5) {
    const qWords = words(query).filter((w) => w.length > 1 || /\d/.test(w));
    if (!qWords.length) return [];
    const qCompact = compact(query);
    const scored = cars.listAvailable().map((car) => {
        const model = compact(car.model);
        const brand = compact(car.brand_name);
        let modelHits = qWords.filter((w) => model.includes(w)).length;
        if (model.length > 2 && qCompact.includes(model)) modelHits += 2; // "wagon r" → "wagonr"
        const brandHits = qWords.filter((w) => brand.includes(w) || car.brand_slug === w).length;
        return { car, modelHits, score: modelHits * 2 + brandHits };
    });
    const anyModel = scored.some((s) => s.modelHits > 0);
    const best = Math.max(0, ...scored.map((s) => s.score));
    // Keep near-best matches only: "xuv 3xo" should not also list the XUV 7XO.
    return scored
        .filter((s) => s.score > 0 && (!anyModel || (s.modelHits > 0 && s.score >= best * 0.75)))
        .sort((a, b) => b.score - a.score || (a.car.sales_rank ?? 999) - (b.car.sales_rank ?? 999))
        .slice(0, limit)
        .map((s) => s.car);
}

router.get('/cars', (req, res) => {
    const matches = matchCars(str(req.query.q, 80));
    res.json(
        matches.map((car) => ({
            name: car.full_name,
            url: `/cars/${car.slug}`,
            body_type: car.body_type,
            fuel_types: car.fuel_types,
            engines: car.engines,
            packages: packagesFor(car).map((p) => ({ name: p.name, price: inr(p.price), includes: p.includes })),
        }))
    );
});

// ---------- Spare parts ----------

// Parts that fit one car, optionally narrowed by free text ("brake pads",
// "oil filter for diesel"). Without a car, a catalog-wide name search.
router.get('/parts', (req, res) => {
    const carQuery = str(req.query.car, 80);
    const partWords = words(str(req.query.q, 80)).filter((w) => w.length > 2 && !['for', 'and', 'the', 'set', 'part', 'parts'].includes(w));
    const partOut = (p, car) => ({
        id: p.id,
        name: p.name,
        category: CATEGORIES[p.category] || p.category,
        price: inr(p.spare_cost),
        fit_note: p.fit_note || null,
        url: car ? `/spares/${p.id}?car=${car.slug}` : `/spares/${p.id}`,
    });
    // A word matches a part if it appears in its name, category or fitment note;
    // a trailing "s" is ignored so "pads" finds "Pad Set".
    const score = (p) => {
        const hay = words(`${p.name} ${p.category} ${CATEGORIES[p.category] || ''} ${p.fit_note || ''}`);
        return partWords.filter((w) => hay.some((h) => h === w || h === w.replace(/s$/, '') || h.startsWith(w))).length;
    };

    if (carQuery) {
        const car = matchCars(carQuery, 1)[0];
        if (!car) return res.json({ car: null, parts: [] });
        let list = spares.listForCar(car.id);
        if (partWords.length) {
            list = list
                .map((p) => ({ p, s: score(p) }))
                .filter((r) => r.s > 0)
                .sort((a, b) => b.s - a.s)
                .map((r) => r.p);
        }
        return res.json({
            car: { name: car.full_name, url: `/spares?car=${car.slug}`, engines: car.engines },
            parts: list.slice(0, 12).map((p) => partOut(p, car)),
        });
    }

    if (!partWords.length) return res.json({ car: null, parts: [] });
    const longest = [...partWords].sort((a, b) => b.length - a.length)[0];
    const { rows } = spares.search({ q: longest.replace(/s$/, ''), limit: 200 });
    const parts = rows
        .map((p) => ({ p, s: score(p) }))
        .filter((r) => r.s > 0)
        .sort((a, b) => b.s - a.s)
        .slice(0, 8)
        .map(({ p }) => ({ ...partOut(p), fits_models: p.fit_count }));
    res.json({ car: null, parts });
});

// ---------- Help center ----------

router.get('/help/search', (req, res) => {
    res.json(searchHelp(str(req.query.q, 200)));
});

// ---------- Support tickets ----------

router.post('/tickets', (req, res) => {
    const key = str(req.get('Idempotency-Key'), 120);
    const ref = str(req.body.customer_id, 64);
    const conversationId = str(req.body.conversation_id, 64);
    if (!key) return res.status(400).json({ error: 'Idempotency-Key header is required' });
    if (!/^[cg][A-Za-z0-9]{1,40}$/.test(ref) || !/^[A-Za-z0-9_-]{1,64}$/.test(conversationId)) {
        return res.status(400).json({ error: 'invalid customer_id or conversation_id' });
    }
    const customerId = parseCustomerRef(ref);
    const ticket = supportTickets.create({
        idempotency_key: key,
        customer_ref: ref,
        customer_id: customerId && customers.findById(customerId) ? customerId : null,
        conversation_id: conversationId,
        reason: str(req.body.reason, 200) || 'Customer asked for a person',
        summary: str(req.body.summary, 2000) || '(no summary)',
    });
    res.status(201).json({ ticket_id: ticket.id });
});

module.exports = router;
