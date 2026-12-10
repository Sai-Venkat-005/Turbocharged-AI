const path = require('path');
const express = require('express');
const session = require('express-session');
const multer = require('multer');

const config = require('./config');
require('./db/db'); // applies schema.sql on startup
const { exposeSessionToViews } = require('./middleware/auth');
const customerRoutes = require('./routes/customer');
const adminRoutes = require('./routes/admin');
const { inr, lakh, CATEGORIES, SALES_PERIOD } = require('./lib/catalog');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Formatting helpers available in every view.
Object.assign(app.locals, { inr, lakh, CATEGORIES, SALES_PERIOD });

app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '7d' }));

app.use(
    session({
        secret: config.sessionSecret,
        resave: false,
        saveUninitialized: false,
        cookie: { maxAge: 1000 * 60 * 60 * 24 * 7 }, // 7 days
    })
);

app.use(exposeSessionToViews);
app.use((req, res, next) => {
    res.locals.currentPath = req.path; // nav highlighting
    next();
});

app.use('/', customerRoutes);
app.use('/admin', adminRoutes);

app.use((req, res) => {
    res.status(404).render('error', { pageTitle: 'Not Found', message: 'That page does not exist.' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError || err.message?.includes('Only JPEG')) {
        return res.status(400).render('error', { pageTitle: 'Upload Error', message: err.message });
    }
    console.error(err);
    res.status(500).render('error', { pageTitle: 'Server Error', message: 'Something went wrong. Please try again.' });
});

app.listen(config.port, () => {
    console.log(`Turbocharged server running at http://localhost:${config.port}`);
});
