/*
 * Spare-part catalog, generated from the vehicle catalog so that every part
 * is mapped to exactly the vehicles it fits.
 *
 * How fitment is decided (see vehicles.js for the per-model data):
 *   - Engine consumables (oil filter, spark plugs, diesel fuel filter) are
 *     tied to an ENGINE FAMILY, so e.g. one "Hyundai/Kia 1.5 CRDi" diesel
 *     filter fits Creta, Seltos, Alcazar, Carens, Sonet, Venue and Syros —
 *     but only their diesel variants, which the fitment note says.
 *   - Brake pads, air and cabin filters are tied to a PLATFORM. Models
 *     sharing a platform (Creta/Seltos, Kushaq/Slavia/Taigun/Virtus/Kylaq,
 *     Baleno/Glanza/Fronx/Taisor, …) share the part; everything else gets
 *     its own.
 *   - Windshield, side mirrors and wiper blades are tied to the BODY SHELL:
 *     shared only by badge-engineered twins (Baleno/Glanza, Fronx/Taisor,
 *     Ertiga/Rumion, Grand Vitara/Hyryder).
 *   - Headlamps, tail lamps and bumpers are styled per brand, so they are
 *     always model-specific — a Seltos headlamp never fits a Creta.
 *
 * Part numbers are left blank on purpose: OEM numbers differ by model year
 * and variant, so the workshop fills them in from the parts catalogue it
 * actually orders from. Prices are indicative list prices for the seed data;
 * edit them in the admin panel.
 */
const { BRANDS, ENGINES, PLATFORMS, SHELLS, VEHICLES } = require('./vehicles');

const CATEGORIES = {
    filters: 'Filters',
    ignition: 'Ignition',
    brakes: 'Brakes',
    glass: 'Glass & Wipers',
    mirrors: 'Mirrors',
    lighting: 'Lighting',
    body: 'Body Panels',
};

// Base price at "compact" segment; scaled per segment below.
const SEGMENT_FACTOR = { entry: 0.8, compact: 1, mid: 1.3, premium: 1.75, ev: 1.2 };

const brandName = Object.fromEntries(BRANDS.map((b) => [b.slug, b.name]));
const fullName = (v) => `${brandName[v.brand]} ${v.model}`;

// Round to a retail-looking price (…49 / …99).
function price(base, segment) {
    const raw = base * (SEGMENT_FACTOR[segment] || 1);
    return Math.max(99, Math.round(raw / 50) * 50 - 1);
}

// Highest segment among the vehicles a shared part fits — shared parts are
// priced for the most premium application, as a parts counter would.
const SEG_ORDER = ['entry', 'compact', 'ev', 'mid', 'premium'];
const topSegment = (vs) => vs.map((v) => v.segment).sort((a, b) => SEG_ORDER.indexOf(b) - SEG_ORDER.indexOf(a))[0];

function groupBy(list, keyFn) {
    const map = new Map();
    for (const item of list) {
        const key = keyFn(item);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(item);
    }
    return map;
}

function buildParts() {
    const parts = [];
    const add = (p) => parts.push({ ...p, key: `${p.category}:${p.name}` });

    // ── Engine-family parts ──
    for (const [code, engine] of Object.entries(ENGINES)) {
        const users = VEHICLES.filter((v) => v.engines.includes(code));
        if (!users.length) continue;
        const multiEngine = (v) => v.engines.length > 1;
        const fit = users.map((v) => ({ slug: v.slug, note: multiEngine(v) ? `${engine.label.replace(/^[^0-9]*/, '')} variants only` : null }));
        const seg = topSegment(users);

        add({
            name: `Engine Oil Filter — ${engine.label}`,
            category: 'filters',
            description: `Spin-on oil filter for the ${engine.label} engine. Replace at every periodic service.`,
            price: price(engine.fuel === 'diesel' ? 450 : 349, seg),
            fit,
        });
        if (engine.fuel === 'petrol') {
            add({
                name: `Spark Plug Set — ${engine.label}`,
                category: 'ignition',
                description: `Complete set of spark plugs for the ${engine.label} engine. Typical interval 20,000–40,000 km.`,
                price: price(1199, seg),
                fit,
            });
        }
        if (engine.fuel === 'diesel') {
            add({
                name: `Diesel Fuel Filter — ${engine.label}`,
                category: 'filters',
                description: `Fuel filter with water separator for the ${engine.label} engine. Protects the common-rail injectors.`,
                price: price(1399, seg),
                fit,
            });
        }
    }

    // ── Platform parts ──
    const byPlatform = groupBy(VEHICLES, (v) => v.platform || v.slug);
    for (const [platform, users] of byPlatform) {
        const label = PLATFORMS[platform] || fullName(users[0]);
        const seg = topSegment(users);
        const fit = users.map((v) => ({ slug: v.slug, note: null }));
        const ice = users.filter((v) => v.engines.length);

        add({
            name: `Front Brake Pad Set — ${label}`,
            category: 'brakes',
            description: `Front disc brake pads (axle set) for the ${label}.`,
            price: price(1899, seg),
            fit,
        });
        add({
            name: `Cabin AC Filter — ${label}`,
            category: 'filters',
            description: `Cabin air / pollen filter for the ${label}. Replace yearly or every 10,000 km.`,
            price: price(449, seg),
            fit,
        });
        if (ice.length) {
            add({
                name: `Engine Air Filter — ${label}`,
                category: 'filters',
                description: `Engine intake air filter element for the ${label}.`,
                price: price(549, seg),
                fit: ice.map((v) => ({ slug: v.slug, note: null })),
            });
        }
    }

    // ── Body-shell parts ──
    const byShell = groupBy(VEHICLES, (v) => v.shell || v.slug);
    for (const [shell, users] of byShell) {
        const label = SHELLS[shell] || fullName(users[0]);
        const seg = topSegment(users);
        const fit = users.map((v) => ({ slug: v.slug, note: null }));

        add({ name: `Front Windshield Glass — ${label}`, category: 'glass', description: `Laminated front windshield for the ${label}. Fitting and sealant extra.`, price: price(5999, seg), fit });
        add({ name: `Wiper Blade Set — ${label}`, category: 'glass', description: `Front wiper blade pair sized for the ${label}.`, price: price(699, seg), fit });
        add({ name: `Side Mirror (ORVM), Right — ${label}`, category: 'mirrors', description: `Right-hand outside rear-view mirror assembly for the ${label}. Colour-matched cover may need painting.`, price: price(3199, seg), fit });
        add({ name: `Side Mirror (ORVM), Left — ${label}`, category: 'mirrors', description: `Left-hand outside rear-view mirror assembly for the ${label}. Colour-matched cover may need painting.`, price: price(3199, seg), fit });
    }

    // ── Model-specific styled parts ──
    for (const v of VEHICLES) {
        const name = fullName(v);
        const fit = [{ slug: v.slug, note: null }];
        add({ name: `Headlamp Assembly, Right — ${name}`, category: 'lighting', description: `Right-hand headlamp unit for the ${name}. Specification differs between base and top variants — confirm at booking.`, price: price(6499, v.segment), fit });
        add({ name: `Tail Lamp, Right — ${name}`, category: 'lighting', description: `Right-hand tail lamp for the ${name}.`, price: price(3499, v.segment), fit });
        add({ name: `Front Bumper — ${name}`, category: 'body', description: `Unpainted front bumper shell for the ${name}. Painting extra.`, price: price(4499, v.segment), fit });
    }

    return parts;
}

module.exports = { CATEGORIES, buildParts };
