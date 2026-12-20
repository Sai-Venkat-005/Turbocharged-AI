const express = require('express');
const { customers, brands, cars, spares, bookings, messages } = require('../db/models');
const { requireCustomer } = require('../middleware/auth');
const { CATEGORIES, packagesFor, findPackage } = require('../lib/catalog');

const router = express.Router();

const PARTS_PAGE_SIZE = 24;

function isBlank(value) {
    return !value || !String(value).trim();
}

// Compact list of every model, for the brand → model pickers (rendered as JSON).
function finderData() {
    return cars.listAvailable().map((c) => ({ slug: c.slug, id: c.id, model: c.model, brand: c.brand_slug, brandName: c.brand_name }));
}

// Signed-in customer, or the account matching the submitted details (created
// if new). Returns { customer } or { error } for the form to show.
function resolveCustomer(req, kindLabel) {
    if (req.session.customer) {
        const existing = customers.findById(req.session.customer.id);
        if (existing) return { customer: existing };
        delete req.session.customer; // account was removed; fall back to the details form
    }

    const { fname, reg_no, gender, email, phone, location } = req.body;
    if ([fname, reg_no, email, phone, location].some(isBlank)) {
        return { error: 'Please fill in all required fields.' };
    }

    let customer = customers.findByEmail(email.trim());
    if (customer && customer.reg_no !== reg_no.trim()) {
        return { error: `An account already exists with this email. Please log in to ${kindLabel}.` };
    }
    if (!customer) {
        customer = customers.create({
            full_name: fname.trim(),
            email: email.trim(),
            reg_no: reg_no.trim().toUpperCase(),
            phone: phone.trim(),
            gender: gender || null,
            location: location.trim(),
        });
    }
    req.session.customer = { id: customer.id, email: customer.email, fullName: customer.full_name };
    return { customer };
}

// A catalog vehicle customers may see (admins can hide models).
function visibleCar(slug) {
    const car = slug ? cars.findBySlug(String(slug)) : null;
    return car && car.status === 'Available' ? car : null;
}

function groupByCategory(parts) {
    const groups = {};
    for (const p of parts) (groups[p.category] ||= []).push(p);
    return Object.keys(CATEGORIES)
        .filter((key) => groups[key])
        .map((key) => ({ key, label: CATEGORIES[key], parts: groups[key] }));
}

// ======================= Home & vehicle catalog =======================

router.get('/', (req, res) => {
    res.render('index', {
        pageTitle: 'Multi-brand car service & genuine-fit parts',
        trending: cars.listTrending(),
        popular: cars.listPopular(8),
        brandList: brands.listWithCounts(),
        bodyTypes: cars.bodyTypes(),
        stats: { brands: brands.listWithCounts().length, models: cars.countAvailable(), parts: spares.countAvailable() },
        finder: finderData(),
    });
});

router.get('/cars', (req, res) => {
    const all = cars.listAvailable();
    const groups = [];
    for (const car of all) {
        let group = groups[groups.length - 1];
        if (!group || group.slug !== car.brand_slug) {
            group = { slug: car.brand_slug, name: car.brand_name, cars: [] };
            groups.push(group);
        }
        group.cars.push(car);
    }
    res.render('cars', {
        pageTitle: 'All cars',
        groups,
        total: all.length,
        bodyTypes: cars.bodyTypes(),
        filters: { brand: String(req.query.brand || ''), body: String(req.query.body || ''), q: String(req.query.q || '') },
    });
});

function renderCar(res, car, { error = null, form = {}, selected = null } = {}) {
    const packages = packagesFor(car);
    res.render('car', {
        pageTitle: `${car.full_name} service`,
        car,
        credit: car.image_credit ? JSON.parse(car.image_credit) : null,
        packages,
        selected: selected || packages[1].id,
        partGroups: groupByCategory(spares.listForCar(car.id)),
        error,
        form,
    });
}

router.get('/cars/:slug', (req, res) => {
    const car = visibleCar(req.params.slug);
    if (!car) return res.redirect('/cars');
    renderCar(res, car, { selected: findPackage(car, req.query.package)?.id });
});

router.post('/cars/:slug/book', (req, res) => {
    const car = visibleCar(req.params.slug);
    if (!car) return res.redirect('/cars');

    const pkg = findPackage(car, req.body.package);
    if (!pkg) return renderCar(res, car, { error: 'Please choose a service package.', form: req.body });

    const { customer, error } = resolveCustomer(req, 'book another service');
    if (error) return renderCar(res, car, { error, form: req.body, selected: pkg.id });

    bookings.createService({ customer_id: customer.id, car_id: car.id, package: pkg.name, amount: pkg.price });
    res.redirect('/pay');
});

// Old service-package URLs (pre multi-brand catalog) → the car page.
router.get('/services/:id', (req, res) => {
    const car = cars.findById(Number(req.params.id));
    res.redirect(car ? `/cars/${car.slug}` : '/cars');
});

// ======================= Spare parts =======================

router.get('/spares', (req, res) => {
    const car = visibleCar(req.query.car);
    const category = CATEGORIES[req.query.category] ? String(req.query.category) : '';
    const q = String(req.query.q || '').trim().slice(0, 80);
    const page = Math.max(1, Number(req.query.page) || 1);

    const { total, rows } = spares.search({
        q,
        category,
        carId: car ? car.id : null,
        limit: PARTS_PAGE_SIZE,
        offset: (page - 1) * PARTS_PAGE_SIZE,
    });

    const counts = Object.fromEntries(spares.categoryCounts(car ? car.id : null).map((r) => [r.category, r.count]));

    res.render('spares', {
        pageTitle: car ? `Parts for ${car.full_name}` : 'Spare parts',
        car,
        parts: rows,
        total,
        page,
        pages: Math.max(1, Math.ceil(total / PARTS_PAGE_SIZE)),
        filters: { category, q },
        counts,
        finder: finderData(),
    });
});

function renderSpare(res, part, { error = null, form = {}, carId = null } = {}) {
    const fitments = spares.fitments(part.id);
    res.render('spare', {
        pageTitle: part.name,
        part,
        fitments,
        selectedCarId: carId || (fitments.length === 1 ? fitments[0].id : null),
        error,
        form,
    });
}

router.get('/spares/:id', (req, res) => {
    const part = spares.findById(Number(req.params.id));
    if (!part || part.status !== 'Available') return res.redirect('/spares');
    const car = visibleCar(req.query.car);
    renderSpare(res, part, { carId: car && spares.fitsCar(part.id, car.id) ? car.id : null });
});

router.post('/spares/:id/book', (req, res) => {
    const part = spares.findById(Number(req.params.id));
    if (!part || part.status !== 'Available') return res.redirect('/spares');

    const carId = Number(req.body.car_id);
    if (!carId || !spares.fitsCar(part.id, carId)) {
        return renderSpare(res, part, { error: 'Please choose which of your vehicles this part is for.', form: req.body });
    }

    const { customer, error } = resolveCustomer(req, 'order another part');
    if (error) return renderSpare(res, part, { error, form: req.body, carId });

    bookings.createSpare({ customer_id: customer.id, spare_id: part.id, car_id: carId, amount: part.spare_cost });
    res.redirect('/pay');
});

router.get('/about', (req, res) => {
    res.render('about', {
        pageTitle: 'About us',
        stats: { brands: brands.listWithCounts().length, models: cars.countAvailable(), parts: spares.countAvailable() },
    });
});

router.get('/contact', (req, res) => {
    res.render('contact', { pageTitle: 'Contact Us' });
});

// ======================= Payment =======================

router.get('/pay', requireCustomer, (req, res) => {
    res.render('pay', {
        pageTitle: 'Payment',
        booking: bookings.findLatestByCustomer(req.session.customer.id),
        error: null,
    });
});

router.post('/pay', requireCustomer, (req, res) => {
    const booking = bookings.findLatestByCustomer(req.session.customer.id);
    const txnId = (req.body.txn_id || '').trim();
    if (isBlank(txnId)) {
        return res.render('pay', { pageTitle: 'Payment', booking, error: 'Please enter a transaction ID.' });
    }

    const updated = bookings.setTransactionIdForLatestPending({
        customer_id: req.session.customer.id,
        transaction_id: txnId,
    });

    if (!updated) {
        return res.render('pay', { pageTitle: 'Payment', booking, error: 'No pending booking was found for your account.' });
    }

    res.redirect('/booking/submitted');
});

router.get('/booking/submitted', requireCustomer, (req, res) => {
    res.render('wait', { pageTitle: 'Booking Submitted' });
});

// ======================= Status =======================

router.get('/status', requireCustomer, (req, res) => {
    res.render('status', {
        pageTitle: 'My Bookings',
        history: bookings.listByCustomer(req.session.customer.id),
        customerRecord: customers.findById(req.session.customer.id),
    });
});

// ======================= Messages =======================

router.get('/message', (req, res) => {
    res.render('message', { pageTitle: 'Contact Us', error: null });
});

router.post('/message', (req, res) => {
    const message = (req.body.message || '').trim();
    if (isBlank(message)) {
        return res.render('message', { pageTitle: 'Contact Us', error: 'Please enter a message.' });
    }

    messages.create({ customer_id: req.session.customer ? req.session.customer.id : null, message });
    res.redirect('/message/sent');
});

router.get('/message/sent', (req, res) => {
    res.render('message_sent', { pageTitle: 'Message Sent' });
});

// ======================= Customer auth =======================

router.get('/account', (req, res) => {
    res.render('account', { pageTitle: 'Log in', error: null, registered: req.query.registered === '1' });
});

router.post('/account/login', (req, res) => {
    const email = (req.body.email || '').trim();
    const pass = (req.body.pass || '').trim();

    const customer = customers.findByEmail(email);
    if (!customer || customer.reg_no.toUpperCase() !== pass.toUpperCase()) {
        return res.render('account', {
            pageTitle: 'Log in',
            error: 'Invalid email or registration number. Please try again.',
            registered: false,
        });
    }

    req.session.customer = { id: customer.id, email: customer.email, fullName: customer.full_name };
    res.redirect('/');
});

router.get('/account/signup', (req, res) => {
    res.render('signup', { pageTitle: 'Create account', error: null, form: {} });
});

router.post('/account/signup', (req, res) => {
    const { fname, reg_no, gender, email, phone, location } = req.body;
    if ([fname, reg_no, email, phone, location].some(isBlank)) {
        return res.render('signup', { pageTitle: 'Create account', error: 'Please fill in all required fields.', form: req.body });
    }

    if (customers.findByEmail(email.trim())) {
        return res.render('signup', {
            pageTitle: 'Create account',
            error: 'An account with this email already exists. Please log in instead.',
            form: req.body,
        });
    }

    customers.create({
        full_name: fname.trim(),
        email: email.trim(),
        reg_no: reg_no.trim().toUpperCase(),
        phone: phone.trim(),
        gender: gender || null,
        location: location.trim(),
    });

    res.redirect('/account?registered=1');
});

router.get('/account/logout', (req, res) => {
    delete req.session.customer;
    res.redirect('/');
});

module.exports = router;
