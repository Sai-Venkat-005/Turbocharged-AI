// db.js applies schema.sql on every connection, so simply requiring it is
// enough to bring the database up to date. This script exists so
// `npm run db:migrate` is an explicit, documented step for first-time setup.
require('./db');
console.log('Database schema is up to date:', require('../config').dbFile);
