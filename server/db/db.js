const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const config = require('../config');

fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });

const db = new Database(config.dbFile);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// A database file created before the v2 catalog (flat `cars` table with no
// brand_id) can't be upgraded in place by CREATE-IF-NOT-EXISTS statements.
const carCols = db.prepare("SELECT name FROM pragma_table_info('cars')").all();
if (carCols.length && !carCols.some((c) => c.name === 'brand_id')) {
    db.close();
    console.error(
        `\n${config.dbFile} uses the old (v1) schema.\n` +
            'Run `npm run db:reset` to rebuild it with the multi-brand catalog (this deletes local demo data).\n'
    );
    process.exit(1);
}

// Schema is applied on every connection (all statements are
// CREATE-TABLE-IF-NOT-EXISTS), so a fresh clone works with just `npm start`
// and `npm run db:migrate` remains available as an explicit, scriptable step.
const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

module.exports = db;
