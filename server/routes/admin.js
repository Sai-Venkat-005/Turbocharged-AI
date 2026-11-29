const express = require('express');
const bcrypt = require('bcryptjs');
const { admins, cars, spares, bookings, messages } = require('../db/models');
const { requireAdmin } = require('../middleware/auth');
const { uploadCarImage, uploadSpareImage } = require('../middleware/upload');

const router = express.Router();

// ======================= Auth =======================

router.get('/login', (req, res) => {
    res.render('admin/login', { pageTitle: 'Admin Login', error: null });
});

router.post('/login', (req, res) => {
    const uname = (req.body.uname || '').trim();
    const pass = (req.body.pass || '').trim();

    const admin = admins.findByUsername(uname);
    if (!admin || !bcrypt.compareSync(pass, admin.password_hash)) {
        return res.render('admin/login', { pageTitle: 'Admin Login', error: 'Invalid username or password.' });
    }

    req.session.admin = { id: admin.id, username: admin.username };
    res.redirect('/admin');
});

router.get('/logout', (req, res) => {
    delete req.session.admin;
    res.redirect('/');
});

// Everything below requires an authenticated admin.
router.use(requireAdmin);

// ======================= Dashboard =======================

router.get('/', (req, res) => {
    res.render('admin/dashboard', {
        pageTitle: 'Dashboard',
        stats: {
            pendingRequests: bookings.countByStatus('Pending'),
            unreadMessages: messages.countUnread(),
            totalCars: cars.listAvailable().length,
            totalSpares: spares.listAvailable().length,
        },
    });
});

// ======================= Service requests (bookings) =======================

router.get('/requests', (req, res) => {
    res.render('admin/requests', { pageTitle: 'Service Requests', requests: bookings.listAll() });
});

router.post('/requests/:id/approve', (req, res) => {
    bookings.setStatus(Number(req.params.id), 'Approved');
    res.redirect('/admin/requests');
});

router.post('/requests/:id/reject', (req, res) => {
    bookings.setStatus(Number(req.params.id), 'Rejected');
    res.redirect('/admin/requests');
});

router.post('/requests/:id/delete', (req, res) => {
    bookings.delete(Number(req.params.id));
    res.redirect('/admin/requests');
});

// ======================= Vehicles (service packages) =======================

router.get('/vehicles', (req, res) => {
    res.render('admin/vehicles', { pageTitle: 'Vehicle Management', vehicles: cars.listAvailable(), error: null, success: null });
});

router.post('/vehicles', uploadCarImage.single('image'), (req, res) => {
    const { car_name, car_type, hire_cost, capacity } = req.body;
    const renderError = (error) =>
        res.render('admin/vehicles', { pageTitle: 'Vehicle Management', vehicles: cars.listAvailable(), error, success: null });

    if (!car_name || !car_type || !hire_cost || !capacity) {
        return renderError('Please fill in all fields.');
    }
    if (!req.file) {
        return renderError('Please choose an image for this service package.');
    }

    cars.create({
        car_name: car_name.trim(),
        car_type: car_type.trim(),
        image: req.file.filename,
        hire_cost: parseInt(hire_cost, 10),
        capacity: parseInt(capacity, 10),
    });

    res.render('admin/vehicles', {
        pageTitle: 'Vehicle Management',
        vehicles: cars.listAvailable(),
        error: null,
        success: 'Vehicle added successfully.',
    });
});

router.post('/vehicles/:id/delete', (req, res) => {
    cars.delete(Number(req.params.id));
    res.redirect('/admin/vehicles');
});

// ======================= Spare parts =======================

router.get('/spares', (req, res) => {
    res.render('admin/spares', { pageTitle: 'Spare Parts Management', parts: spares.listAvailable(), error: null, success: null });
});

router.post('/spares', uploadSpareImage.single('image'), (req, res) => {
    const { car_name, spare_type, spare_cost } = req.body;
    const renderError = (error) =>
        res.render('admin/spares', { pageTitle: 'Spare Parts Management', parts: spares.listAvailable(), error, success: null });

    if (!car_name || !spare_type || !spare_cost) {
        return renderError('Please fill in all fields.');
    }
    if (!req.file) {
        return renderError('Please choose an image for this spare part.');
    }

    spares.create({
        car_name: car_name.trim(),
        spare_type: spare_type.trim(),
        image: req.file.filename,
        spare_cost: parseInt(spare_cost, 10),
    });

    res.render('admin/spares', {
        pageTitle: 'Spare Parts Management',
        parts: spares.listAvailable(),
        error: null,
        success: 'Spare part added successfully.',
    });
});

router.post('/spares/:id/delete', (req, res) => {
    spares.delete(Number(req.params.id));
    res.redirect('/admin/spares');
});

// ======================= Messages =======================

router.get('/messages', (req, res) => {
    res.render('admin/messages', { pageTitle: 'Client Messages', messages: messages.listAll() });
});

router.post('/messages/:id/delete', (req, res) => {
    messages.delete(Number(req.params.id));
    res.redirect('/admin/messages');
});

module.exports = router;
