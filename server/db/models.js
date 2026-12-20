const db = require('./db');

const admins = {
    findByUsername(username) {
        return db.prepare('SELECT * FROM admins WHERE username = ?').get(username);
    },
};

const customers = {
    findByEmail(email) {
        return db.prepare('SELECT * FROM customers WHERE email = ?').get(email);
    },
    findById(id) {
        return db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    },
    create({ full_name, email, reg_no, phone, gender, location }) {
        const result = db
            .prepare(
                'INSERT INTO customers (full_name, email, reg_no, phone, gender, location) VALUES (?, ?, ?, ?, ?, ?)'
            )
            .run(full_name, email, reg_no, phone, gender, location);
        return customers.findById(result.lastInsertRowid);
    },
};

// ======================= Brands =======================

const brands = {
    listAll() {
        return db.prepare('SELECT * FROM brands ORDER BY sort_order, name').all();
    },
    // Brands with at least one available model, with the model count.
    listWithCounts() {
        return db
            .prepare(
                `SELECT b.*, COUNT(c.id) AS model_count
                 FROM brands b JOIN cars c ON c.brand_id = b.id AND c.status = 'Available'
                 GROUP BY b.id ORDER BY b.sort_order, b.name`
            )
            .all();
    },
    findById(id) {
        return db.prepare('SELECT * FROM brands WHERE id = ?').get(id);
    },
    findOrCreate(name) {
        const existing = db.prepare('SELECT * FROM brands WHERE lower(name) = lower(?)').get(name);
        if (existing) return existing;
        const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const id = db.prepare('INSERT INTO brands (name, slug) VALUES (?, ?)').run(name, slug).lastInsertRowid;
        return brands.findById(id);
    },
};

// ======================= Cars (vehicle models) =======================

const CAR_SELECT = `
    SELECT c.*, b.name AS brand_name, b.slug AS brand_slug, b.sort_order AS brand_order,
           b.name || ' ' || c.model AS full_name
    FROM cars c JOIN brands b ON b.id = c.brand_id
`;

const cars = {
    listAvailable() {
        return db
            .prepare(
                `${CAR_SELECT} WHERE c.status = 'Available'
                 ORDER BY b.sort_order, b.name, c.sales_rank IS NULL, c.sales_rank, c.model`
            )
            .all();
    },
    // Admin list: every vehicle, including ones hidden from the site.
    listAll() {
        return db
            .prepare(`${CAR_SELECT} ORDER BY b.sort_order, b.name, c.sales_rank IS NULL, c.sales_rank, c.model`)
            .all();
    },
    listPopular(limit = 8) {
        return db
            .prepare(`${CAR_SELECT} WHERE c.status = 'Available' AND c.sales_rank IS NOT NULL ORDER BY c.sales_rank LIMIT ?`)
            .all(limit);
    },
    listTrending() {
        return db
            .prepare(`${CAR_SELECT} WHERE c.status = 'Available' AND c.is_trending = 1 ORDER BY c.sales_rank IS NULL, c.sales_rank`)
            .all();
    },
    findById(id) {
        return db.prepare(`${CAR_SELECT} WHERE c.id = ?`).get(id);
    },
    findBySlug(slug) {
        return db.prepare(`${CAR_SELECT} WHERE c.slug = ?`).get(slug);
    },
    bodyTypes() {
        return db
            .prepare("SELECT body_type, COUNT(*) AS count FROM cars WHERE status = 'Available' GROUP BY body_type ORDER BY count DESC")
            .all();
    },
    create({ brand_id, model, body_type, fuel_types, seats, service_price, is_trending, image }) {
        const brand = brands.findById(brand_id);
        const slug = `${brand.slug}-${model}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const result = db
            .prepare(
                `INSERT INTO cars (brand_id, model, slug, body_type, fuel_types, seats, service_price, is_trending, image)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(brand_id, model, slug, body_type, fuel_types, seats, service_price, is_trending ? 1 : 0, image || null);
        return cars.findById(result.lastInsertRowid);
    },
    update(id, { model, body_type, fuel_types, seats, service_price, is_trending, status, image }) {
        db.prepare(
            `UPDATE cars SET model = ?, body_type = ?, fuel_types = ?, seats = ?, service_price = ?, is_trending = ?, status = ?,
                             image = COALESCE(?, image),
                             image_credit = CASE WHEN ? IS NOT NULL THEN NULL ELSE image_credit END
             WHERE id = ?`
        ).run(model, body_type, fuel_types, seats, service_price, is_trending ? 1 : 0, status, image || null, image || null, id);
        return cars.findById(id);
    },
    setTrending(id, trending) {
        return db.prepare('UPDATE cars SET is_trending = ? WHERE id = ?').run(trending ? 1 : 0, id);
    },
    delete(id) {
        return db.prepare('DELETE FROM cars WHERE id = ?').run(id);
    },
    countAvailable() {
        return db.prepare("SELECT COUNT(*) AS count FROM cars WHERE status = 'Available'").get().count;
    },
};

// ======================= Spares & fitment =======================

// fit_count: how many vehicles the part fits (shared parts fit several).
const SPARE_SELECT = `
    SELECT s.*, (SELECT COUNT(*) FROM spare_fitments f WHERE f.spare_id = s.id) AS fit_count
    FROM spares s
`;

const spares = {
    findById(id) {
        return db.prepare(`${SPARE_SELECT} WHERE s.id = ?`).get(id);
    },
    // Vehicles a part fits, with the fitment note, ordered by brand.
    // includeHidden: admin edit form also needs vehicles hidden from the site.
    fitments(spareId, { includeHidden = false } = {}) {
        return db
            .prepare(
                `SELECT c.id, c.slug, c.model, b.name AS brand_name, b.name || ' ' || c.model AS full_name, f.note
                 FROM spare_fitments f
                 JOIN cars c ON c.id = f.car_id
                 JOIN brands b ON b.id = c.brand_id
                 WHERE f.spare_id = ? AND (@all OR c.status = 'Available')
                 ORDER BY b.sort_order, c.model`
            )
            .all({ all: includeHidden ? 1 : 0 }, spareId);
    },
    fitsCar(spareId, carId) {
        return !!db.prepare('SELECT 1 FROM spare_fitments WHERE spare_id = ? AND car_id = ?').get(spareId, carId);
    },
    // Every part that fits one vehicle, plus which OTHER vehicles share it.
    listForCar(carId) {
        return db
            .prepare(
                `SELECT s.*, f.note AS fit_note,
                        (SELECT group_concat(b2.name || ' ' || c2.model, ', ')
                           FROM spare_fitments f2
                           JOIN cars c2 ON c2.id = f2.car_id
                           JOIN brands b2 ON b2.id = c2.brand_id
                          WHERE f2.spare_id = s.id AND f2.car_id != f.car_id) AS also_fits
                 FROM spare_fitments f
                 JOIN spares s ON s.id = f.spare_id
                 WHERE f.car_id = ? AND s.status = 'Available'
                 ORDER BY s.category, s.name`
            )
            .all(carId);
    },
    // Catalog search for the parts finder / admin list.
    // includeHidden: admin view, also lists parts marked Unavailable.
    search({ q = '', category = '', carId = null, limit = 24, offset = 0, includeHidden = false } = {}) {
        const where = includeHidden ? ['1 = 1'] : ["s.status = 'Available'"];
        const params = {};
        if (q) {
            where.push('s.name LIKE @q');
            params.q = `%${q}%`;
        }
        if (category) {
            where.push('s.category = @category');
            params.category = category;
        }
        if (carId) {
            where.push('EXISTS (SELECT 1 FROM spare_fitments f WHERE f.spare_id = s.id AND f.car_id = @carId)');
            params.carId = carId;
        }
        const clause = `WHERE ${where.join(' AND ')}`;
        const total = db.prepare(`SELECT COUNT(*) AS count FROM spares s ${clause}`).get(params).count;
        const rows = db
            .prepare(`${SPARE_SELECT} ${clause} ORDER BY s.category, s.name LIMIT @limit OFFSET @offset`)
            .all({ ...params, limit, offset });
        return { total, rows };
    },
    categoryCounts(carId = null) {
        if (carId) {
            return db
                .prepare(
                    `SELECT s.category, COUNT(*) AS count FROM spares s
                     JOIN spare_fitments f ON f.spare_id = s.id AND f.car_id = ?
                     WHERE s.status = 'Available' GROUP BY s.category`
                )
                .all(carId);
        }
        return db
            .prepare("SELECT category, COUNT(*) AS count FROM spares WHERE status = 'Available' GROUP BY category")
            .all();
    },
    create({ name, category, description, part_number, image, spare_cost, fitments }) {
        const insert = db.transaction(() => {
            const id = db
                .prepare(
                    'INSERT INTO spares (name, category, description, part_number, image, spare_cost) VALUES (?, ?, ?, ?, ?, ?)'
                )
                .run(name, category, description || null, part_number || null, image || null, spare_cost).lastInsertRowid;
            const fit = db.prepare('INSERT INTO spare_fitments (spare_id, car_id, note) VALUES (?, ?, ?)');
            fitments.forEach((f) => fit.run(id, f.car_id, f.note || null));
            return id;
        });
        return spares.findById(insert());
    },
    // Replaces the part's fields and fitment list. Vehicles that stay selected
    // keep their existing note; newly added ones get `newNote`.
    update(id, { name, category, description, part_number, image, spare_cost, status, carIds, newNote }) {
        db.transaction(() => {
            db.prepare(
                `UPDATE spares SET name = ?, category = ?, description = ?, part_number = ?, spare_cost = ?, status = ?,
                                   image = COALESCE(?, image)
                 WHERE id = ?`
            ).run(name, category, description || null, part_number || null, spare_cost, status, image || null, id);

            const keep = new Set(carIds);
            const current = db.prepare('SELECT car_id FROM spare_fitments WHERE spare_id = ?').all(id).map((r) => r.car_id);
            const del = db.prepare('DELETE FROM spare_fitments WHERE spare_id = ? AND car_id = ?');
            current.filter((c) => !keep.has(c)).forEach((c) => del.run(id, c));
            const add = db.prepare('INSERT OR IGNORE INTO spare_fitments (spare_id, car_id, note) VALUES (?, ?, ?)');
            carIds.forEach((c) => add.run(id, c, newNote || null));
        })();
        return spares.findById(id);
    },
    delete(id) {
        return db.prepare('DELETE FROM spares WHERE id = ?').run(id);
    },
    countAvailable() {
        return db.prepare("SELECT COUNT(*) AS count FROM spares WHERE status = 'Available'").get().count;
    },
    countFitments() {
        return db.prepare('SELECT COUNT(*) AS count FROM spare_fitments').get().count;
    },
};

// ======================= Bookings =======================

const BOOKING_SELECT = `
    SELECT
        b.id, b.customer_id, b.kind, b.car_id, b.spare_id, b.package, b.amount,
        b.status, b.transaction_id, b.created_at,
        br.name || ' ' || c.model AS car_name,
        c.slug     AS car_slug,
        s.name     AS spare_name,
        s.category AS spare_category
    FROM bookings b
    LEFT JOIN cars   c  ON b.car_id = c.id
    LEFT JOIN brands br ON br.id = c.brand_id
    LEFT JOIN spares s  ON b.spare_id = s.id
`;

const bookings = {
    createService({ customer_id, car_id, package: pkg, amount }) {
        return db
            .prepare("INSERT INTO bookings (customer_id, kind, car_id, package, amount, status) VALUES (?, 'service', ?, ?, ?, 'Pending')")
            .run(customer_id, car_id, pkg, amount).lastInsertRowid;
    },
    createSpare({ customer_id, spare_id, car_id, amount }) {
        return db
            .prepare("INSERT INTO bookings (customer_id, kind, spare_id, car_id, amount, status) VALUES (?, 'spare', ?, ?, ?, 'Pending')")
            .run(customer_id, spare_id, car_id, amount).lastInsertRowid;
    },
    findById(id) {
        return db.prepare(`${BOOKING_SELECT} WHERE b.id = ?`).get(id);
    },
    findLatestByCustomer(customer_id) {
        return db.prepare(`${BOOKING_SELECT} WHERE b.customer_id = ? ORDER BY b.id DESC LIMIT 1`).get(customer_id);
    },
    listByCustomer(customer_id) {
        return db.prepare(`${BOOKING_SELECT} WHERE b.customer_id = ? ORDER BY b.id DESC`).all(customer_id);
    },
    setTransactionIdForLatestPending({ customer_id, transaction_id }) {
        const result = db
            .prepare(
                `UPDATE bookings SET transaction_id = ?
                 WHERE id = (
                     SELECT id FROM bookings WHERE customer_id = ? AND status = 'Pending' ORDER BY id DESC LIMIT 1
                 )`
            )
            .run(transaction_id, customer_id);
        return result.changes > 0;
    },
    listAll() {
        return db
            .prepare(
                `SELECT x.*, cu.full_name, cu.phone, cu.email
                 FROM (${BOOKING_SELECT}) x
                 JOIN customers cu ON x.customer_id = cu.id
                 ORDER BY x.id DESC`
            )
            .all();
    },
    setStatus(id, status) {
        return db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run(status, id);
    },
    delete(id) {
        return db.prepare('DELETE FROM bookings WHERE id = ?').run(id);
    },
    countByStatus(status) {
        return db.prepare('SELECT COUNT(*) AS count FROM bookings WHERE status = ?').get(status).count;
    },
};

const messages = {
    create({ customer_id, message }) {
        const result = db
            .prepare("INSERT INTO messages (customer_id, message, status) VALUES (?, ?, 'Unread')")
            .run(customer_id ?? null, message);
        return result.lastInsertRowid;
    },
    listAll() {
        return db
            .prepare(
                `SELECT m.*, cu.full_name, cu.email
                 FROM messages m
                 LEFT JOIN customers cu ON m.customer_id = cu.id
                 ORDER BY m.id DESC`
            )
            .all();
    },
    delete(id) {
        return db.prepare('DELETE FROM messages WHERE id = ?').run(id);
    },
    countUnread() {
        return db.prepare("SELECT COUNT(*) AS count FROM messages WHERE status = 'Unread'").get().count;
    },
};

// ======================= Support tickets (assistant handoffs) =======================

const TICKET_SELECT = `
    SELECT t.*, cu.full_name, cu.email, cu.phone
    FROM support_tickets t
    LEFT JOIN customers cu ON cu.id = t.customer_id
`;

const supportTickets = {
    // Idempotent: the same key returns the ticket it already created.
    create({ idempotency_key, customer_ref, customer_id, conversation_id, reason, summary }) {
        db.prepare(
            `INSERT INTO support_tickets (idempotency_key, customer_ref, customer_id, conversation_id, reason, summary)
             VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (idempotency_key) DO NOTHING`
        ).run(idempotency_key, customer_ref, customer_id ?? null, conversation_id, reason, summary);
        return db.prepare('SELECT * FROM support_tickets WHERE idempotency_key = ?').get(idempotency_key);
    },
    findById(id) {
        return db.prepare(`${TICKET_SELECT} WHERE t.id = ?`).get(id);
    },
    listAll() {
        return db.prepare(`${TICKET_SELECT} ORDER BY t.status = 'Closed', t.id DESC`).all();
    },
    // Closing one ticket closes any other open ticket for the same chat:
    // the chat itself is handed back to the assistant.
    closeThread(customer_ref, conversation_id) {
        return db
            .prepare(
                `UPDATE support_tickets SET status = 'Closed', closed_at = datetime('now')
                 WHERE customer_ref = ? AND conversation_id = ? AND status = 'Open'`
            )
            .run(customer_ref, conversation_id);
    },
    countOpen() {
        return db.prepare("SELECT COUNT(*) AS count FROM support_tickets WHERE status = 'Open'").get().count;
    },
};

module.exports = { admins, customers, brands, cars, spares, bookings, messages, supportTickets };
