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

const cars = {
    listAvailable() {
        return db.prepare("SELECT * FROM cars WHERE status = 'Available' ORDER BY id DESC").all();
    },
    findById(id) {
        return db.prepare('SELECT * FROM cars WHERE id = ?').get(id);
    },
    create({ car_name, car_type, image, hire_cost, capacity }) {
        const result = db
            .prepare(
                "INSERT INTO cars (car_name, car_type, image, hire_cost, capacity, status) VALUES (?, ?, ?, ?, ?, 'Available')"
            )
            .run(car_name, car_type, image, hire_cost, capacity);
        return cars.findById(result.lastInsertRowid);
    },
    delete(id) {
        return db.prepare('DELETE FROM cars WHERE id = ?').run(id);
    },
};

const spares = {
    listAvailable() {
        return db.prepare("SELECT * FROM spares WHERE status = 'Available' ORDER BY id DESC").all();
    },
    findById(id) {
        return db.prepare('SELECT * FROM spares WHERE id = ?').get(id);
    },
    create({ car_name, spare_type, image, spare_cost }) {
        const result = db
            .prepare(
                "INSERT INTO spares (car_name, spare_type, image, spare_cost, status) VALUES (?, ?, ?, ?, 'Available')"
            )
            .run(car_name, spare_type, image, spare_cost);
        return spares.findById(result.lastInsertRowid);
    },
    delete(id) {
        return db.prepare('DELETE FROM spares WHERE id = ?').run(id);
    },
};

const BOOKING_JOIN = `
    SELECT
        b.id, b.customer_id, b.car_id, b.spare_id, b.status, b.transaction_id, b.created_at,
        c.car_name   AS car_name,
        c.hire_cost  AS car_cost,
        s.car_name   AS spare_vehicle,
        s.spare_type AS spare_type,
        s.spare_cost AS spare_cost
    FROM bookings b
    LEFT JOIN cars   c ON b.car_id = c.id
    LEFT JOIN spares s ON b.spare_id = s.id
`;

const bookings = {
    createForCar({ customer_id, car_id }) {
        const result = db
            .prepare("INSERT INTO bookings (customer_id, car_id, status) VALUES (?, ?, 'Pending')")
            .run(customer_id, car_id);
        return result.lastInsertRowid;
    },
    createForSpare({ customer_id, spare_id }) {
        const result = db
            .prepare("INSERT INTO bookings (customer_id, spare_id, status) VALUES (?, ?, 'Pending')")
            .run(customer_id, spare_id);
        return result.lastInsertRowid;
    },
    findLatestByCustomer(customer_id) {
        return db.prepare(`${BOOKING_JOIN} WHERE b.customer_id = ? ORDER BY b.id DESC LIMIT 1`).get(customer_id);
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
                `SELECT
                    b.id, b.status, b.transaction_id, b.created_at,
                    cu.full_name, cu.phone,
                    c.car_name   AS car_name,
                    c.hire_cost  AS car_cost,
                    s.car_name   AS spare_vehicle,
                    s.spare_type AS spare_type,
                    s.spare_cost AS spare_cost
                 FROM bookings b
                 JOIN customers cu ON b.customer_id = cu.id
                 LEFT JOIN cars   c ON b.car_id = c.id
                 LEFT JOIN spares s ON b.spare_id = s.id
                 ORDER BY b.id DESC`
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

module.exports = { admins, customers, cars, spares, bookings, messages };
