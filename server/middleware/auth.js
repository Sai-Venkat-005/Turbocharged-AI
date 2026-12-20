function requireCustomer(req, res, next) {
    if (!req.session.customer) {
        return res.redirect('/account');
    }
    next();
}

function requireAdmin(req, res, next) {
    if (!req.session.admin) {
        return res.redirect('/admin/login');
    }
    next();
}

// Makes the logged-in customer/admin (if any) available to every view
// without each route having to pass it explicitly.
function exposeSessionToViews(req, res, next) {
    res.locals.customer = req.session.customer || null;
    res.locals.admin = req.session.admin || null;
    next();
}

module.exports = { requireCustomer, requireAdmin, exposeSessionToViews };
