const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const config = require('../config');

fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });

const db = new Database(config.dbFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Schema is applied on every connection (all statements are
// CREATE-TABLE-IF-NOT-EXISTS), so a fresh clone works with just `npm start`
// and `npm run db:migrate` remains available as an explicit, scriptable step.
const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

module.exports = db;
