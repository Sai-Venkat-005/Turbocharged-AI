// npm run db:reset — delete the local SQLite file and re-seed from scratch.
const fs = require('fs');
const config = require('../config');

for (const suffix of ['', '-wal', '-shm', '-journal']) {
    fs.rmSync(config.dbFile + suffix, { force: true });
}
console.log(`Deleted ${config.dbFile}`);
require('./seed');
