require('dotenv').config();
const path = require('path');

module.exports = {
    port: Number(process.env.PORT) || 8000,
    sessionSecret: process.env.SESSION_SECRET || 'dev-secret-change-me',
    dbFile: path.resolve(__dirname, process.env.DB_FILE || './data/turbocharged.db'),
    seedAdminUsername: process.env.SEED_ADMIN_USERNAME || 'admin',
    seedAdminPassword: process.env.SEED_ADMIN_PASSWORD || 'admin',
};
