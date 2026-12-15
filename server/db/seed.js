const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const db = require('./db');
const config = require('../config');
const { BRANDS, ENGINES, VEHICLES } = require('./catalog/vehicles');
const { buildParts } = require('./catalog/parts');

// Starting price of the periodic service package, by vehicle segment.
const SERVICE_BASE = { entry: 2999, compact: 3499, mid: 4499, premium: 5999, ev: 2499 };

function seedAdmin() {
    const existing = db.prepare('SELECT id FROM admins WHERE username = ?').get(config.seedAdminUsername);
    if (existing) {
        console.log(`Admin "${config.seedAdminUsername}" already exists, skipping.`);
        return;
    }

    const passwordHash = bcrypt.hashSync(config.seedAdminPassword, 10);
    db.prepare('INSERT INTO admins (username, password_hash) VALUES (?, ?)').run(
        config.seedAdminUsername,
        passwordHash
    );
    console.log(`Created admin account "${config.seedAdminUsername}".`);
}

function loadCredits() {
    const file = path.join(__dirname, 'catalog', 'image-credits.json');
    return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
}

function seedCatalog() {
    const { count } = db.prepare('SELECT COUNT(*) AS count FROM cars').get();
    if (count > 0) {
        console.log(`cars table already has ${count} row(s), skipping catalog. (npm run db:reset to rebuild)`);
        return;
    }

    const credits = loadCredits();
    const imageDir = path.join(__dirname, '..', 'public', 'uploads', 'cars');

    const insertBrand = db.prepare('INSERT INTO brands (name, slug, sort_order) VALUES (?, ?, ?)');
    const insertCar = db.prepare(`
        INSERT INTO cars (brand_id, model, slug, body_type, fuel_types, seats, engines, service_price,
                          sales_units, sales_rank, sales_growth, sales_note, is_trending, image, image_credit)
        VALUES (@brand_id, @model, @slug, @body_type, @fuel_types, @seats, @engines, @service_price,
                @sales_units, @sales_rank, @sales_growth, @sales_note, @is_trending, @image, @image_credit)`);
    const insertSpare = db.prepare(
        'INSERT INTO spares (name, category, description, spare_cost) VALUES (?, ?, ?, ?)'
    );
    const insertFit = db.prepare('INSERT INTO spare_fitments (spare_id, car_id, note) VALUES (?, ?, ?)');

    const run = db.transaction(() => {
        const brandIds = {};
        BRANDS.forEach((b, i) => {
            brandIds[b.slug] = insertBrand.run(b.name, b.slug, (i + 1) * 10).lastInsertRowid;
        });

        const carIds = {};
        for (const v of VEHICLES) {
            const credit = credits[v.slug];
            const hasImage = credit && fs.existsSync(path.join(imageDir, credit.image));
            carIds[v.slug] = insertCar.run({
                brand_id: brandIds[v.brand],
                model: v.model,
                slug: v.slug,
                body_type: v.body,
                fuel_types: v.fuels,
                seats: v.seats,
                engines: v.engines.map((e) => ENGINES[e].label).join(' | ') || 'Electric motor',
                service_price: SERVICE_BASE[v.segment],
                sales_units: v.sales?.units ?? null,
                sales_rank: v.sales?.rank ?? null,
                sales_growth: v.sales?.growth ?? null,
                sales_note: v.sales?.note ?? null,
                is_trending: v.trending ? 1 : 0,
                image: hasImage ? credit.image : null,
                // Workshop-supplied photos (source: 'own') carry no credit line.
                image_credit: hasImage && credit.source !== 'own'
                    ? JSON.stringify({ author: credit.author, license: credit.license, licenseUrl: credit.licenseUrl, pageUrl: credit.pageUrl })
                    : null,
            }).lastInsertRowid;
        }

        const parts = buildParts();
        let fitments = 0;
        for (const p of parts) {
            const spareId = insertSpare.run(p.name, p.category, p.description, p.price).lastInsertRowid;
            for (const f of p.fit) {
                insertFit.run(spareId, carIds[f.slug], f.note);
                fitments++;
            }
        }

        console.log(`Seeded ${BRANDS.length} brands, ${VEHICLES.length} vehicles, ${parts.length} spare parts, ${fitments} fitments.`);
    });
    run();
}

seedAdmin();
seedCatalog();

console.log('Seeding complete.');
