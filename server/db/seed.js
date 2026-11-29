const bcrypt = require('bcryptjs');
const db = require('./db');
const config = require('../config');

function seedAdmin() {
    const existing = db.prepare('SELECT id FROM admins WHERE username = ?').get(config.seedAdminUsername);
    if (existing) {
        console.log(`Admin "${config.seedAdminUsername}" already exists, skipping.`);
        return;
    }

    const passwordHash = bcrypt.hashSync(config.seedAdminPassword, 10);
    db.prepare('INSERT INTO admins (username, password_hash) VALUES (?, ?)').run(
        config.seedAdminUsername,
        passwordHash
    );
    console.log(`Created admin account "${config.seedAdminUsername}".`);
}

const CARS = [
    { car_name: 'Maruti Suzuki Alto', car_type: 'Hatchback', image: 'alto.jpg', hire_cost: 2499, capacity: 5 },
    { car_name: 'Honda Amaze', car_type: 'Sedan', image: 'amaze.jpg', hire_cost: 3499, capacity: 5 },
    { car_name: 'Maruti Suzuki Baleno', car_type: 'Hatchback', image: 'baleno.jpg', hire_cost: 2999, capacity: 5 },
    { car_name: 'Maruti Suzuki Brezza', car_type: 'Compact SUV', image: 'brezza.jpg', hire_cost: 3999, capacity: 5 },
    { car_name: 'Maruti Suzuki Ciaz', car_type: 'Sedan', image: 'ciaz.jpg', hire_cost: 3499, capacity: 5 },
    { car_name: 'Hyundai Creta', car_type: 'SUV', image: 'creta.jpeg', hire_cost: 4499, capacity: 5 },
    { car_name: 'Renault Duster', car_type: 'SUV', image: 'duster.jpg', hire_cost: 3999, capacity: 5 },
    { car_name: 'Maruti Suzuki Dzire', car_type: 'Sedan', image: 'dzire.jpg', hire_cost: 2999, capacity: 5 },
    { car_name: 'Hyundai i10', car_type: 'Hatchback', image: 'i10.jpg', hire_cost: 2499, capacity: 5 },
    { car_name: 'Hyundai i20', car_type: 'Hatchback', image: 'i20.jpg', hire_cost: 2999, capacity: 5 },
    { car_name: 'Renault Kwid', car_type: 'Hatchback', image: 'kwid.jpg', hire_cost: 2199, capacity: 5 },
    { car_name: 'Tata Nexon', car_type: 'Compact SUV', image: 'nexon.jpeg', hire_cost: 3999, capacity: 5 },
    { car_name: 'Maruti Suzuki S-Cross', car_type: 'SUV', image: 'scross.jpg', hire_cost: 3999, capacity: 5 },
    { car_name: 'Kia Seltos', car_type: 'SUV', image: 'seltos.jpg', hire_cost: 4499, capacity: 5 },
    { car_name: 'Maruti Suzuki Swift', car_type: 'Hatchback', image: 'swift.jpg', hire_cost: 2699, capacity: 5 },
    { car_name: 'Tata Tiago', car_type: 'Hatchback', image: 'tiago.jpg', hire_cost: 2199, capacity: 5 },
    { car_name: 'Hyundai Verna', car_type: 'Sedan', image: 'verna.jpeg', hire_cost: 3999, capacity: 5 },
    { car_name: 'Maruti Suzuki Wagon R', car_type: 'Hatchback', image: 'wagon-r.jpg', hire_cost: 2299, capacity: 5 },
    { car_name: 'Mahindra XUV500', car_type: 'SUV', image: 'xuv500.jpg', hire_cost: 4999, capacity: 7 },
];

const SPARES = [
    { car_name: 'Maruti Alto', spare_type: 'Side Mirror', image: 'alto_sm.jpg', spare_cost: 799 },
    { car_name: 'Maruti Alto', spare_type: 'Wiper Blades (Pair)', image: 'alto_wipers.jpg', spare_cost: 399 },
    { car_name: 'Maruti Alto', spare_type: 'Windshield', image: 'alto_ws.jpg', spare_cost: 3499 },
    { car_name: 'Maruti Brezza', spare_type: 'Tail Light Cluster', image: 'brezza_tc.jpg', spare_cost: 1999 },
    { car_name: 'Universal', spare_type: 'Clutch Plate', image: 'clutchplate.jpg', spare_cost: 1899 },
    { car_name: 'Universal', spare_type: 'LED Headlight Kit', image: 'ledlights.jpg', spare_cost: 1499 },
    { car_name: 'Maruti Swift', spare_type: 'Side Mirror', image: 'swift_sm.jpg', spare_cost: 799 },
];

function seedCars() {
    const { count } = db.prepare('SELECT COUNT(*) AS count FROM cars').get();
    if (count > 0) {
        console.log(`cars table already has ${count} row(s), skipping.`);
        return;
    }

    const insert = db.prepare(
        'INSERT INTO cars (car_name, car_type, image, hire_cost, capacity, status) VALUES (@car_name, @car_type, @image, @hire_cost, @capacity, \'Available\')'
    );
    const insertMany = db.transaction((rows) => rows.forEach((row) => insert.run(row)));
    insertMany(CARS);
    console.log(`Seeded ${CARS.length} service packages into cars.`);
}

function seedSpares() {
    const { count } = db.prepare('SELECT COUNT(*) AS count FROM spares').get();
    if (count > 0) {
        console.log(`spares table already has ${count} row(s), skipping.`);
        return;
    }

    const insert = db.prepare(
        'INSERT INTO spares (car_name, spare_type, image, spare_cost, status) VALUES (@car_name, @spare_type, @image, @spare_cost, \'Available\')'
    );
    const insertMany = db.transaction((rows) => rows.forEach((row) => insert.run(row)));
    insertMany(SPARES);
    console.log(`Seeded ${SPARES.length} spare parts.`);
}

seedAdmin();
seedCars();
seedSpares();

console.log('Seeding complete.');
