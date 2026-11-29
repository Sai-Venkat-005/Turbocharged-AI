const express = require('express');
const { customers, cars, spares, bookings, messages } = require('../db/models');
const { requireCustomer } = require('../middleware/auth');

const router = express.Router();

function isBlank(value) {
    return !value || !String(value).trim();
}

// ======================= Home & listings =======================

router.get('/', (req, res) => {
    res.render('index', { pageTitle: 'Home', cars: cars.listAvailable() });
});

router.get('/spares', (req, res) => {
    res.render('spares', { pageTitle: 'Spare Parts', parts: spares.listAvailable() });
});

router.get('/contact', (req, res) => {
    res.render('contact', { pageTitle: 'Contact Us' });
});

// ======================= Book a service package =======================

router.get('/services/:id', (req, res) => {
    const car = cars.findById(Number(req.params.id));
    if (!car) return res.redirect('/');
    res.render('book_car', { pageTitle: `Book Service — ${car.car_name}`, car, error: null, form: {} });
});

router.post('/services/:id/book', (req, res) => {
    const car = cars.findById(Number(req.params.id));
    if (!car) return res.redirect('/');

    // Already signed in: just open a fresh booking for this package under
    // the existing account, no need to re-collect contact details.
    if (req.session.customer) {
        bookings.createForCar({ customer_id: req.session.customer.id, car_id: car.id });
        return res.redirect('/pay');
    }

    const { fname, reg_no, gender, email, phone, location } = req.body;
    if ([fname, reg_no, email, phone, location].some(isBlank)) {
        return res.render('book_car', {
            pageTitle: `Book Service — ${car.car_name}`,
            car,
            error: 'Please fill in all required fields.',
            form: req.body,
        });
    }

    let customer = customers.findByEmail(email.trim());
    if (customer && customer.reg_no !== reg_no.trim()) {
        return res.render('book_car', {
            pageTitle: `Book Service — ${car.car_name}`,
            car,
            error: 'An account already exists with this email. Please log in to book another service.',
            form: req.body,
        });
    }
    if (!customer) {
        customer = customers.create({
            full_name: fname.trim(),
            email: email.trim(),
            reg_no: reg_no.trim(),
            phone: phone.trim(),
            gender: gender || null,
            location: location.trim(),
        });
    }

    bookings.createForCar({ customer_id: customer.id, car_id: car.id });
    req.session.customer = { id: customer.id, email: customer.email, fullName: customer.full_name };
    res.redirect('/pay');
});

// ======================= Book a spare part =======================

router.get('/spares/:id', (req, res) => {
    const part = spares.findById(Number(req.params.id));
    if (!part) return res.redirect('/spares');
    res.render('book_spare', { pageTitle: `Order — ${part.spare_type}`, part, error: null, form: {} });
});

router.post('/spares/:id/book', (req, res) => {
    const part = spares.findById(Number(req.params.id));
    if (!part) return res.redirect('/spares');

    if (req.session.customer) {
        bookings.createForSpare({ customer_id: req.session.customer.id, spare_id: part.id });
        return res.redirect('/pay');
    }

    const { fname, reg_no, gender, email, phone, location } = req.body;
    if ([fname, reg_no, email, phone, location].some(isBlank)) {
        return res.render('book_spare', {
            pageTitle: `Order — ${part.spare_type}`,
            part,
            error: 'Please fill in all required fields.',
            form: req.body,
        });
    }

    let customer = customers.findByEmail(email.trim());
    if (customer && customer.reg_no !== reg_no.trim()) {
        return res.render('book_spare', {
            pageTitle: `Order — ${part.spare_type}`,
            part,
            error: 'An account already exists with this email. Please log in to order another part.',
            form: req.body,
        });
    }
    if (!customer) {
        customer = customers.create({
            full_name: fname.trim(),
            email: email.trim(),
            reg_no: reg_no.trim(),
            phone: phone.trim(),
            gender: gender || null,
            location: location.trim(),
        });
    }

    bookings.createForSpare({ customer_id: customer.id, spare_id: part.id });
    req.session.customer = { id: customer.id, email: customer.email, fullName: customer.full_name };
    res.redirect('/pay');
});

// ======================= Payment =======================

router.get('/pay', requireCustomer, (req, res) => {
    res.render('pay', { pageTitle: 'Payment', error: null });
});

router.post('/pay', requireCustomer, (req, res) => {
    const txnId = (req.body.txn_id || '').trim();
    if (isBlank(txnId)) {
        return res.render('pay', { pageTitle: 'Payment', error: 'Please enter a transaction ID.' });
    }

    const updated = bookings.setTransactionIdForLatestPending({
        customer_id: req.session.customer.id,
        transaction_id: txnId,
    });

    if (!updated) {
        return res.render('pay', {
            pageTitle: 'Payment',
            error: 'No pending booking was found for your account.',
        });
    }

    res.redirect('/booking/submitted');
});

router.get('/booking/submitted', requireCustomer, (req, res) => {
    res.render('wait', { pageTitle: 'Booking Submitted' });
});

// ======================= Status =======================

router.get('/status', requireCustomer, (req, res) => {
    const booking = bookings.findLatestByCustomer(req.session.customer.id);
    const customerRecord = customers.findById(req.session.customer.id);
    res.render('status', { pageTitle: 'My Booking Status', booking, customerRecord });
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
    res.render('account', { pageTitle: 'Customer Login', error: null, registered: req.query.registered === '1' });
});

router.post('/account/login', (req, res) => {
    const email = (req.body.email || '').trim();
    const pass = (req.body.pass || '').trim();

    const customer = customers.findByEmail(email);
    if (!customer || customer.reg_no !== pass) {
        return res.render('account', {
            pageTitle: 'Customer Login',
            error: 'Invalid email or registration number. Please try again.',
            registered: false,
        });
    }

    req.session.customer = { id: customer.id, email: customer.email, fullName: customer.full_name };
    res.redirect('/');
});

router.get('/account/signup', (req, res) => {
    res.render('signup', { pageTitle: 'Register', error: null, form: {} });
});

router.post('/account/signup', (req, res) => {
    const { fname, reg_no, gender, email, phone, location } = req.body;
    if ([fname, reg_no, email, phone, location].some(isBlank)) {
        return res.render('signup', { pageTitle: 'Register', error: 'Please fill in all required fields.', form: req.body });
    }

    if (customers.findByEmail(email.trim())) {
        return res.render('signup', {
            pageTitle: 'Register',
            error: 'An account with this email already exists. Please log in instead.',
            form: req.body,
        });
    }

    customers.create({
        full_name: fname.trim(),
        email: email.trim(),
        reg_no: reg_no.trim(),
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
