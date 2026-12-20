// Service packages, part categories and display helpers shared by routes and views.
const { CATEGORIES } = require('../db/catalog/parts');

// Price = car.service_price × factor. EVs get EV-specific inclusions.
const PACKAGES = [
    {
        id: 'essential',
        name: 'Essential',
        factor: 1,
        tagline: 'Periodic service',
        includes: ['Engine oil + oil filter', 'Multi-point inspection', 'Fluid top-ups', 'Exterior wash'],
        evIncludes: ['Battery & motor health scan', 'Multi-point inspection', 'Brake fluid & coolant check', 'Exterior wash'],
    },
    {
        id: 'comprehensive',
        name: 'Comprehensive',
        factor: 1.6,
        tagline: 'Recommended',
        includes: ['Everything in Essential', 'Air + cabin filter', 'Brake clean & adjust', 'Wheel alignment & balancing'],
        evIncludes: ['Everything in Essential', 'Cabin filter', 'Brake clean & adjust', 'Wheel alignment & balancing'],
    },
    {
        id: 'premium',
        name: 'Premium Care',
        factor: 2.3,
        tagline: 'Full rejuvenation',
        includes: ['Everything in Comprehensive', 'Spark plugs / fuel filter', 'Full AC service', 'Interior deep clean'],
        evIncludes: ['Everything in Comprehensive', 'HV system diagnostics', 'Full AC service', 'Interior deep clean'],
    },
];

const isEv = (car) => /^electric$/i.test(car.fuel_types);

function packagesFor(car) {
    const ev = isEv(car);
    return PACKAGES.map((p) => ({
        id: p.id,
        name: p.name,
        tagline: p.tagline,
        includes: ev ? p.evIncludes : p.includes,
        price: Math.round((car.service_price * p.factor) / 50) * 50 - 1,
    }));
}

const findPackage = (car, id) => packagesFor(car).find((p) => p.id === id) || null;

const inr = (n) => '₹' + Number(n).toLocaleString('en-IN');

// 126204 → "1.26 L"
const lakh = (n) => (n >= 100000 ? (n / 100000).toFixed(2) + ' L' : (n / 1000).toFixed(1) + 'k');

const SALES_PERIOD = 'H1 2026';

module.exports = { CATEGORIES, PACKAGES, packagesFor, findPackage, isEv, inr, lakh, SALES_PERIOD };
