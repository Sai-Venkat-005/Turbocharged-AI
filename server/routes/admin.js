const express = require('express');
const bcrypt = require('bcryptjs');
const config = require('../config');
const { admins, brands, cars, spares, bookings, messages, supportTickets } = require('../db/models');
const { agentConsoleRequest } = require('../lib/support-agent');
const { requireAdmin } = require('../middleware/auth');
const { uploadCarImage, uploadSpareImage } = require('../middleware/upload');
const { CATEGORIES } = require('../lib/catalog');

const router = express.Router();

const ADMIN_PARTS_PAGE_SIZE = 40;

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
            totalCars: cars.countAvailable(),
            totalSpares: spares.countAvailable(),
            totalFitments: spares.countFitments(),
            totalBrands: brands.listWithCounts().length,
            openTickets: config.supportEnabled ? supportTickets.countOpen() : 0,
        },
        recent: bookings.listAll().slice(0, 6),
    });
});

// ======================= Service requests (bookings) =======================

router.get('/requests', (req, res) => {
    res.render('admin/requests', { pageTitle: 'Bookings', requests: bookings.listAll() });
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

// ======================= Vehicles =======================

function renderVehicles(res, { error = null, success = null, form = {} } = {}) {
    res.render('admin/vehicles', {
        pageTitle: 'Vehicles',
        vehicles: cars.listAll(),
        brandList: brands.listAll(),
        error,
        success,
        form,
    });
}

router.get('/vehicles', (req, res) => renderVehicles(res));

router.post('/vehicles', uploadCarImage.single('image'), (req, res) => {
    const { brand_id, new_brand, model, body_type, fuel_types, seats, service_price, is_trending } = req.body;
    const fail = (error) => renderVehicles(res, { error, form: req.body });

    if ((!brand_id && !new_brand?.trim()) || [model, body_type, fuel_types, seats, service_price].some((v) => !v || !String(v).trim())) {
        return fail('Please fill in all fields.');
    }

    const brand = new_brand?.trim() ? brands.findOrCreate(new_brand.trim()) : brands.findById(Number(brand_id));
    if (!brand) return fail('Please choose a brand.');

    try {
        cars.create({
            brand_id: brand.id,
            model: model.trim(),
            body_type: body_type.trim(),
            fuel_types: fuel_types.trim(),
            seats: parseInt(seats, 10),
            service_price: parseInt(service_price, 10),
            is_trending: is_trending === 'on',
            image: req.file ? req.file.filename : null,
        });
    } catch (err) {
        if (String(err.message).includes('UNIQUE')) return fail(`${brand.name} ${model.trim()} is already in the catalog.`);
        throw err;
    }

    renderVehicles(res, { success: `${brand.name} ${model.trim()} added.` });
});

// ---- Edit a vehicle ----

const isBlank = (v) => !v || !String(v).trim();

function renderVehicleEdit(res, car, { error = null, form = null } = {}) {
    res.render('admin/vehicle-edit', { pageTitle: `Edit ${car.full_name}`, car, form: form || car, error });
}

router.get('/vehicles/:id/edit', (req, res) => {
    const car = cars.findById(Number(req.params.id));
    if (!car) return res.redirect('/admin/vehicles');
    renderVehicleEdit(res, car);
});

router.post('/vehicles/:id', uploadCarImage.single('image'), (req, res) => {
    const car = cars.findById(Number(req.params.id));
    if (!car) return res.redirect('/admin/vehicles');

    const { model, body_type, fuel_types, seats, service_price, is_trending, status } = req.body;
    if ([model, body_type, fuel_types, seats, service_price].some(isBlank)) {
        return renderVehicleEdit(res, car, { error: 'Please fill in all fields.', form: { ...car, ...req.body } });
    }

    try {
        cars.update(car.id, {
            model: model.trim(),
            body_type: body_type.trim(),
            fuel_types: fuel_types.trim(),
            seats: parseInt(seats, 10),
            service_price: parseInt(service_price, 10),
            is_trending: is_trending === 'on',
            status: status === 'Unavailable' ? 'Unavailable' : 'Available',
            image: req.file ? req.file.filename : null,
        });
    } catch (err) {
        if (String(err.message).includes('UNIQUE')) {
            return renderVehicleEdit(res, car, { error: 'Another vehicle of this brand already has that model name.', form: { ...car, ...req.body } });
        }
        throw err;
    }
    res.redirect('/admin/vehicles#v-' + car.id);
});

router.post('/vehicles/:id/trending', (req, res) => {
    const car = cars.findById(Number(req.params.id));
    if (car) cars.setTrending(car.id, !car.is_trending);
    res.redirect('/admin/vehicles#v-' + Number(req.params.id));
});

router.post('/vehicles/:id/delete', (req, res) => {
    cars.delete(Number(req.params.id));
    res.redirect('/admin/vehicles');
});

// ======================= Spare parts =======================

function renderSpares(req, res, { error = null, success = null, form = {} } = {}) {
    const car = req.query.car ? cars.findBySlug(String(req.query.car)) : null;
    const category = CATEGORIES[req.query.category] ? String(req.query.category) : '';
    const q = String(req.query.q || '').trim().slice(0, 80);
    const page = Math.max(1, Number(req.query.page) || 1);
    const { total, rows } = spares.search({
        q,
        category,
        carId: car ? car.id : null,
        limit: ADMIN_PARTS_PAGE_SIZE,
        offset: (page - 1) * ADMIN_PARTS_PAGE_SIZE,
        includeHidden: true,
    });

    res.render('admin/spares', {
        pageTitle: 'Spare Parts',
        parts: rows.map((p) => ({ ...p, fitments: spares.fitments(p.id, { includeHidden: true }) })),
        total,
        page,
        pages: Math.max(1, Math.ceil(total / ADMIN_PARTS_PAGE_SIZE)),
        filters: { car: car ? car.slug : '', category, q },
        vehicles: cars.listAll(),
        error,
        success,
        form,
    });
}

router.get('/spares', (req, res) => renderSpares(req, res));

router.post('/spares', uploadSpareImage.single('image'), (req, res) => {
    const { name, category, description, part_number, spare_cost, fit_note } = req.body;
    const fail = (error) => renderSpares(req, res, { error, form: req.body });

    if (!name?.trim() || !CATEGORIES[category] || !spare_cost) {
        return fail('Please fill in the part name, category and price.');
    }

    // Checkbox list → array of car ids; every id must be a real vehicle.
    const carIds = [].concat(req.body.car_ids || []).map(Number).filter(Boolean);
    const valid = carIds.filter((id) => cars.findById(id));
    if (!valid.length) return fail('Select at least one vehicle this part fits.');

    try {
        spares.create({
            name: name.trim(),
            category,
            description: description?.trim(),
            part_number: part_number?.trim(),
            image: req.file ? req.file.filename : null,
            spare_cost: parseInt(spare_cost, 10),
            fitments: valid.map((car_id) => ({ car_id, note: fit_note?.trim() || null })),
        });
    } catch (err) {
        if (String(err.message).includes('UNIQUE')) return fail('A part with this name already exists.');
        throw err;
    }

    renderSpares(req, res, { success: `${name.trim()} added — fits ${valid.length} vehicle${valid.length > 1 ? 's' : ''}.` });
});

// ---- Edit a spare part ----

function renderSpareEdit(res, part, { error = null, form = null } = {}) {
    const fitments = spares.fitments(part.id, { includeHidden: true });
    res.render('admin/spare-edit', {
        pageTitle: `Edit part`,
        part,
        fitments,
        vehicles: cars.listAll(),
        form: form || { ...part, car_ids: fitments.map((f) => f.id) },
        error,
    });
}

router.get('/spares/:id/edit', (req, res) => {
    const part = spares.findById(Number(req.params.id));
    if (!part) return res.redirect('/admin/spares');
    renderSpareEdit(res, part);
});

router.post('/spares/:id', uploadSpareImage.single('image'), (req, res) => {
    const part = spares.findById(Number(req.params.id));
    if (!part) return res.redirect('/admin/spares');

    const { name, category, description, part_number, spare_cost, fit_note, status } = req.body;
    const fail = (error) => renderSpareEdit(res, part, { error, form: { ...part, ...req.body } });

    if (!name?.trim() || !CATEGORIES[category] || !spare_cost) return fail('Please fill in the part name, category and price.');
    const carIds = [].concat(req.body.car_ids || []).map(Number).filter((id) => id && cars.findById(id));
    if (!carIds.length) return fail('Select at least one vehicle this part fits.');

    try {
        spares.update(part.id, {
            name: name.trim(),
            category,
            description: description?.trim(),
            part_number: part_number?.trim(),
            image: req.file ? req.file.filename : null,
            spare_cost: parseInt(spare_cost, 10),
            status: status === 'Unavailable' ? 'Unavailable' : 'Available',
            carIds,
            newNote: fit_note?.trim(),
        });
    } catch (err) {
        if (String(err.message).includes('UNIQUE')) return fail('A part with this name already exists.');
        throw err;
    }
    res.redirect('/admin/spares?q=' + encodeURIComponent(name.trim().split(' — ')[0]));
});

router.post('/spares/:id/delete', (req, res) => {
    spares.delete(Number(req.params.id));
    // Return to the same filtered page; only ever a local path, never the Referer's host.
    let back = '/admin/spares';
    try {
        const ref = new URL(req.get('Referer') || '', 'http://local');
        if (ref.pathname === '/admin/spares') back = ref.pathname + ref.search;
    } catch { /* malformed Referer: use the default */ }
    res.redirect(back);
});

// ======================= Messages =======================

router.get('/messages', (req, res) => {
    res.render('admin/messages', { pageTitle: 'Messages', messages: messages.listAll() });
});

router.post('/messages/:id/delete', (req, res) => {
    messages.delete(Number(req.params.id));
    res.redirect('/admin/messages');
});

// ======================= Support chats (assistant handoffs) =======================
// The assistant opens a ticket when it hands a chat to a person. Staff read the
// transcript here and reply; the reply is posted to the agent service, which
// shows it in the customer's chat widget. "Close" hands the chat back to the bot.

router.use('/support', (req, res, next) => (config.supportEnabled ? next() : res.redirect('/admin')));

router.get('/support', (req, res) => {
    res.render('admin/support', { pageTitle: 'Support chats', tickets: supportTickets.listAll() });
});

const threadPath = (t) => `/v1/agent/threads/${encodeURIComponent(t.customer_ref)}/${encodeURIComponent(t.conversation_id)}`;

async function renderTicket(res, ticket, { error = null, success = null, reply = '' } = {}) {
    let thread = null;
    let agentError = null;
    try {
        const { status, body } = await agentConsoleRequest(threadPath(ticket));
        if (status === 200) thread = body;
        else agentError = status === 401 ? 'The agent service rejected the console key (check AGENT_CONSOLE_KEY).' : `The agent service answered ${status}.`;
    } catch {
        agentError = 'The support assistant service is not reachable, so the conversation cannot be shown.';
    }
    res.render('admin/support-ticket', { pageTitle: `Support chat #${ticket.id}`, ticket, thread, agentError, error, success, reply });
}

router.get('/support/:id', async (req, res, next) => {
    try {
        const ticket = supportTickets.findById(Number(req.params.id));
        if (!ticket) return res.redirect('/admin/support');
        await renderTicket(res, ticket, { success: req.query.sent ? 'Reply sent.' : req.query.closed ? 'Reply sent and chat handed back to the assistant.' : null });
    } catch (err) {
        next(err);
    }
});

router.post('/support/:id/reply', async (req, res, next) => {
    try {
        const ticket = supportTickets.findById(Number(req.params.id));
        if (!ticket) return res.redirect('/admin/support');
        const reply = String(req.body.reply || '').trim();
        const close = req.body.close === 'on';
        if (!reply) return renderTicket(res, ticket, { error: 'Please write a reply.' });
        if (reply.length > 4000) return renderTicket(res, ticket, { error: 'Replies are limited to 4,000 characters.', reply });

        let result;
        try {
            result = await agentConsoleRequest(`${threadPath(ticket)}/reply`, { method: 'POST', body: { reply, close } });
        } catch {
            return renderTicket(res, ticket, { error: 'The support assistant service is not reachable. Your reply was not sent.', reply });
        }
        if (result.status === 409) {
            supportTickets.closeThread(ticket.customer_ref, ticket.conversation_id);
            return renderTicket(res, supportTickets.findById(ticket.id), {
                error: 'This chat is already back with the assistant, so the reply was not sent. The ticket has been closed.',
                reply,
            });
        }
        if (result.status !== 200) return renderTicket(res, ticket, { error: `The agent service answered ${result.status}. Your reply was not sent.`, reply });

        if (close) supportTickets.closeThread(ticket.customer_ref, ticket.conversation_id);
        res.redirect(`/admin/support/${ticket.id}?${close ? 'closed' : 'sent'}=1`);
    } catch (err) {
        next(err);
    }
});

module.exports = router;
