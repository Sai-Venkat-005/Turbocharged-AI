/*
 * script.js — Turbocharged Car Care Center
 * Clean vanilla JavaScript, no external dependencies.
 *
 * Sections:
 *   1. Data            — services & packages catalog (single source of truth)
 *   2. Mobile menu      — hamburger toggle, a11y state, outside/Escape close
 *   3. Scroll spy        — highlights the active nav link while scrolling
 *   4. Services grid     — renders cards + category filter chips
 *   5. Packages grid      — renders package tiers
 *   6. Booking form        — select/cost sync, validation, confirmation banner
 *   7. Misc                — footer year
 */
'use strict';

/* ======================= 1. DATA ======================= */

const CATEGORIES = [
    { id: 'all', label: 'All Services', icon: '🧰' },
    { id: 'wash', label: 'Wash & Detailing', icon: '🚿' },
    { id: 'service', label: 'Periodic Servicing', icon: '🛠️' },
    { id: 'repair', label: 'Mechanical Repairs', icon: '⚙️' },
    { id: 'diagnostic', label: 'Diagnostics', icon: '🩺' },
    { id: 'spare', label: 'Spare Parts', icon: '🧩' },
];

const SERVICES = [
    {
        id: 'foam-wash',
        name: 'Exterior Foam Wash',
        category: 'wash',
        price: 299,
        icon: '🚿',
        desc: 'Snow-foam exterior wash, wheel degreasing and a microfiber hand dry.',
    },
    {
        id: 'interior-detail',
        name: 'Interior Sanitization & Detailing',
        category: 'wash',
        price: 899,
        icon: '🧴',
        desc: 'Full vacuum, dashboard polish and an ozone sanitization treatment.',
    },
    {
        id: 'basic-service',
        name: 'Basic Periodic Service',
        category: 'service',
        price: 2499,
        icon: '🛠️',
        desc: 'Engine oil & filter change, plus a 20-point safety inspection.',
    },
    {
        id: 'complete-service',
        name: 'Complete Car Service',
        category: 'service',
        price: 4999,
        icon: '🔧',
        desc: 'Full fluid top-up, brake check, AC service and filter replacement.',
    },
    {
        id: 'wheel-care',
        name: 'Wheel Alignment & Balancing',
        category: 'repair',
        price: 999,
        icon: '🛞',
        desc: 'Computerized 3D wheel alignment and dynamic wheel balancing.',
    },
    {
        id: 'brake-service',
        name: 'Brake Pad & Disc Service',
        category: 'repair',
        price: 1799,
        icon: '🧯',
        desc: 'Brake pad replacement, disc resurfacing and brake fluid top-up.',
    },
    {
        id: 'engine-diagnostics',
        name: 'Engine Diagnostics (OBD Scan)',
        category: 'diagnostic',
        price: 599,
        icon: '🩺',
        desc: 'Computerized fault-code scan with a detailed health report.',
    },
    {
        id: 'ac-check',
        name: 'AC Performance Check',
        category: 'diagnostic',
        price: 699,
        icon: '❄️',
        desc: 'Gas pressure check, cooling performance test and filter clean.',
    },
    {
        id: 'spare-fitting',
        name: 'Genuine Spare Parts Fitting',
        category: 'spare',
        price: 299,
        icon: '🧩',
        desc: 'Batteries, filters, belts and wipers — fitted with genuine parts.',
    },
];

const PACKAGES = [
    {
        id: 'basic-care',
        name: 'Basic Care',
        price: 1499,
        highlight: false,
        features: [
            'Exterior foam wash',
            'Interior vacuum',
            'Tyre air & pressure check',
            'Fluid top-up check',
        ],
    },
    {
        id: 'standard-care',
        name: 'Standard Care',
        price: 3499,
        highlight: true,
        features: [
            'Everything in Basic Care',
            'Engine oil & filter change',
            'Brake inspection',
            'Battery health check',
            'AC performance check',
        ],
    },
    {
        id: 'premium-care',
        name: 'Premium Care',
        price: 6999,
        highlight: false,
        features: [
            'Everything in Standard Care',
            'Wheel alignment & balancing',
            'Full interior & exterior detailing',
            'Engine diagnostics (OBD scan)',
            '3-month service warranty',
        ],
    },
];

/* ======================= Helpers ======================= */

const inr = (amount) => '₹' + Number(amount).toLocaleString('en-IN');
const categoryLabel = (id) => (CATEGORIES.find((c) => c.id === id) || {}).label || id;
const $ = (selector, scope) => (scope || document).querySelector(selector);
const $$ = (selector, scope) => Array.from((scope || document).querySelectorAll(selector));

document.addEventListener('DOMContentLoaded', () => {
    initMobileMenu();
    initScrollSpy();
    initServicesSection();
    initPackagesSection();
    initBookingForm();
    initFooterYear();
});

/* ======================= 2. Mobile menu ======================= */

function initMobileMenu() {
    const menuBtn = $('#menu-btn');
    const mobileMenu = $('#mobile-menu');
    const iconOpen = $('#icon-open');
    const iconClose = $('#icon-close');
    if (!menuBtn || !mobileMenu) return;

    const setOpen = (open) => {
        mobileMenu.classList.toggle('hidden', !open);
        menuBtn.setAttribute('aria-expanded', String(open));
        iconOpen.classList.toggle('hidden', open);
        iconClose.classList.toggle('hidden', !open);
    };

    menuBtn.addEventListener('click', () => {
        const isOpen = menuBtn.getAttribute('aria-expanded') === 'true';
        setOpen(!isOpen);
    });

    // Close after choosing a link
    $$('a', mobileMenu).forEach((link) => link.addEventListener('click', () => setOpen(false)));

    // Close on outside click
    document.addEventListener('click', (event) => {
        if (menuBtn.getAttribute('aria-expanded') !== 'true') return;
        if (mobileMenu.contains(event.target) || menuBtn.contains(event.target)) return;
        setOpen(false);
    });

    // Close on Escape
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') setOpen(false);
    });
}

/* ======================= 3. Scroll spy ======================= */

function initScrollSpy() {
    const sections = $$('main section[id]');
    if (!sections.length || !('IntersectionObserver' in window)) return;

    const setActive = (id) => {
        $$('.nav-link').forEach((link) => {
            const match = link.getAttribute('href') === `#${id}`;
            link.classList.toggle('is-active', match);
            if (match) {
                link.setAttribute('aria-current', 'true');
            } else {
                link.removeAttribute('aria-current');
            }
        });
    };

    const observer = new IntersectionObserver(
        (entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) setActive(entry.target.id);
            });
        },
        { rootMargin: '-45% 0px -50% 0px', threshold: 0 }
    );

    sections.forEach((section) => observer.observe(section));
}

/* ======================= 4. Services grid + filters ======================= */

let activeCategory = 'all';

function initServicesSection() {
    renderHeroChips();
    renderFilterChips(); // built once; setActiveCategory() updates state in place afterwards
    renderServicesGrid();
}

function renderHeroChips() {
    const list = $('#home ul[aria-label="All available service categories"]');
    if (!list) return;

    list.innerHTML = CATEGORIES.filter((c) => c.id !== 'all')
        .map(
            (c) => `
        <li>
            <a href="#services" data-category="${c.id}"
               class="hero-chip inline-flex items-center gap-1.5 bg-slate-800/80 border border-slate-700 text-slate-300 text-sm px-3 py-1.5 rounded-full hover:border-orange-500 hover:text-orange-400 transition-colors">
                <span aria-hidden="true">${c.icon}</span> ${c.label}
            </a>
        </li>`
        )
        .join('');

    $$('.hero-chip', list).forEach((chip) =>
        chip.addEventListener('click', () => setActiveCategory(chip.dataset.category))
    );
}

function renderFilterChips() {
    const group = $('#filter-group');
    if (!group) return;

    group.innerHTML = CATEGORIES.map(
        (c) => `
        <button type="button" data-category="${c.id}"
                aria-pressed="${c.id === activeCategory}"
                class="filter-chip inline-flex items-center gap-1.5 text-sm font-medium px-4 py-2 rounded-lg border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400 ${
                    c.id === activeCategory
                        ? 'bg-orange-500 border-orange-500 text-white'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:border-orange-500 hover:text-orange-400'
                }">
            <span aria-hidden="true">${c.icon}</span> ${c.label}
        </button>`
    ).join('');

    $$('.filter-chip', group).forEach((btn) =>
        btn.addEventListener('click', () => setActiveCategory(btn.dataset.category))
    );
}

function setActiveCategory(categoryId) {
    activeCategory = categoryId;

    // Update existing filter buttons in place (rather than re-rendering them)
    // so keyboard focus isn't lost when a chip is activated.
    $$('.filter-chip').forEach((btn) => {
        const isActive = btn.dataset.category === categoryId;
        btn.setAttribute('aria-pressed', String(isActive));
        btn.classList.toggle('bg-orange-500', isActive);
        btn.classList.toggle('border-orange-500', isActive);
        btn.classList.toggle('text-white', isActive);
        btn.classList.toggle('bg-slate-800', !isActive);
        btn.classList.toggle('border-slate-700', !isActive);
        btn.classList.toggle('text-slate-300', !isActive);
    });

    renderServicesGrid();
}

function renderServicesGrid() {
    const grid = $('#services-grid');
    const empty = $('#services-empty');
    if (!grid) return;

    const items = SERVICES.filter((s) => activeCategory === 'all' || s.category === activeCategory);

    grid.innerHTML = items
        .map(
            (s) => `
        <article class="tc-animate-in bg-slate-900 border border-slate-800 rounded-xl p-6 hover:border-orange-500/40 transition-all flex flex-col">
            <div class="text-3xl mb-3" aria-hidden="true">${s.icon}</div>
            <h3 class="text-lg font-semibold text-white">${s.name}</h3>
            <p class="text-slate-500 text-xs mt-1 uppercase tracking-wide">${categoryLabel(s.category)}</p>
            <p class="text-slate-400 text-sm mt-3 flex-1">${s.desc}</p>
            <div class="flex items-center justify-between mt-5 pt-4 border-t border-slate-800">
                <span class="text-orange-400 font-bold text-lg">${inr(s.price)}</span>
                <button type="button" data-book-service="${s.id}"
                        class="bg-orange-500 text-white text-sm px-4 py-2 rounded-lg hover:bg-orange-600 transition-colors font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400">
                    Book This Service →
                </button>
            </div>
        </article>`
        )
        .join('');

    empty.classList.toggle('hidden', items.length > 0);

    $$('[data-book-service]', grid).forEach((btn) =>
        btn.addEventListener('click', () => prefillBooking('service', btn.dataset.bookService))
    );
}

/* ======================= 5. Packages grid ======================= */

function initPackagesSection() {
    const grid = $('#packages-grid');
    if (!grid) return;

    grid.innerHTML = PACKAGES.map(
        (p) => `
        <div class="relative bg-slate-900 border ${
            p.highlight ? 'border-orange-500' : 'border-slate-800'
        } rounded-2xl p-6 flex flex-col">
            ${
                p.highlight
                    ? '<span class="absolute -top-3 left-1/2 -translate-x-1/2 bg-orange-500 text-white text-xs font-semibold px-3 py-1 rounded-full">Most Popular</span>'
                    : ''
            }
            <h3 class="text-xl font-bold text-white mt-2">${p.name}</h3>
            <p class="text-orange-400 font-extrabold text-3xl mt-3">${inr(p.price)}</p>
            <ul class="mt-5 space-y-2.5 text-sm text-slate-400 flex-1">
                ${p.features
                    .map((f) => `<li class="flex items-start gap-2"><span class="text-orange-400" aria-hidden="true">✓</span><span>${f}</span></li>`)
                    .join('')}
            </ul>
            <button type="button" data-book-package="${p.id}"
                    class="mt-6 w-full text-center py-2.5 rounded-lg font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-400 ${
                        p.highlight
                            ? 'bg-orange-500 text-white hover:bg-orange-600'
                            : 'bg-slate-800 text-white hover:bg-slate-700 border border-slate-700'
                    }">
                Choose ${p.name} →
            </button>
        </div>`
    ).join('');

    $$('[data-book-package]', grid).forEach((btn) =>
        btn.addEventListener('click', () => prefillBooking('package', btn.dataset.bookPackage))
    );
}

/* ======================= 6. Booking form ======================= */

function initBookingForm() {
    populateServiceSelect();

    const form = $('#booking-form');
    const serviceSelect = $('#service-type');
    const costInput = $('#service-cost');
    if (!form || !serviceSelect || !costInput) return;

    serviceSelect.addEventListener('change', () => {
        const option = serviceSelect.selectedOptions[0];
        costInput.value = option && option.dataset.price ? option.dataset.price : '';
        clearFieldError(serviceSelect);
    });

    const fields = ['full-name', 'email', 'service-type', 'service-cost', 'message'].map((id) => $(`#${id}`));
    fields.forEach((field) => {
        field.addEventListener('input', () => clearFieldError(field));
        field.addEventListener('blur', () => validateField(field));
    });

    form.addEventListener('submit', (event) => {
        event.preventDefault();

        const results = fields.map(validateField);
        const firstInvalid = fields[results.findIndex((valid) => !valid)];

        if (firstInvalid) {
            firstInvalid.focus();
            showBanner('error', 'Please fix the highlighted fields before submitting.');
            return;
        }

        const data = {
            name: $('#full-name').value.trim(),
            email: $('#email').value.trim(),
            service: serviceSelect.selectedOptions[0].textContent.trim(),
            cost: Number(costInput.value),
            message: $('#message').value.trim(),
        };

        // No backend is wired up in this static build. In production this
        // request would POST to a booking endpoint (equivalent of the PHP
        // app's book_car.php / pay.php flow). We still show a confirmation
        // so the booking intent is clear to the visitor.
        submitBooking(data)
            .catch(() => {
                /* static demo: nothing to recover from, confirmation still shown below */
            })
            .finally(() => {
                showBanner(
                    'success',
                    `Thanks, ${data.name}! Your request for "${data.service}" (${inr(
                        data.cost
                    )}) has been received. We'll contact you at ${data.email} within 24 hours to confirm payment and drop-off.`
                );
                form.reset();
                fields.forEach(clearFieldError);
            });
    });
}

function populateServiceSelect() {
    const select = $('#service-type');
    if (!select) return;

    const serviceGroup = document.createElement('optgroup');
    serviceGroup.label = 'Individual Services';
    SERVICES.forEach((s) => {
        const option = document.createElement('option');
        option.value = `service:${s.id}`;
        option.textContent = `${s.name} — ${inr(s.price)}`;
        option.dataset.price = String(s.price);
        serviceGroup.appendChild(option);
    });

    const packageGroup = document.createElement('optgroup');
    packageGroup.label = 'Service Packages';
    PACKAGES.forEach((p) => {
        const option = document.createElement('option');
        option.value = `package:${p.id}`;
        option.textContent = `${p.name} Package — ${inr(p.price)}`;
        option.dataset.price = String(p.price);
        packageGroup.appendChild(option);
    });

    select.appendChild(serviceGroup);
    select.appendChild(packageGroup);
}

function prefillBooking(type, id) {
    const select = $('#service-type');
    if (!select) return;

    const value = `${type}:${id}`;
    select.value = value;
    select.dispatchEvent(new Event('change'));

    $('#book').scrollIntoView({ behavior: 'smooth', block: 'start' });
    const nameField = $('#full-name');
    if (nameField) window.setTimeout(() => nameField.focus(), 400);
}

/* ---- Field-level validation ---- */

const VALIDATORS = {
    'full-name': (value) => (value.trim().length >= 2 ? '' : 'Please enter your full name (at least 2 characters).'),
    email: (value) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? '' : 'Please enter a valid email address.'),
    'service-type': (value) => (value ? '' : 'Please select a service or package.'),
    'service-cost': (value) => (Number(value) > 0 ? '' : 'Service cost must be greater than zero.'),
    message: (value) => (value.trim().length >= 10 ? '' : 'Please add a short message (at least 10 characters).'),
};

function validateField(field) {
    const validator = VALIDATORS[field.id];
    if (!validator) return true;

    const message = validator(field.value);
    const errorEl = $(`#${field.id}-error`);

    if (message) {
        field.classList.add('invalid');
        field.setAttribute('aria-invalid', 'true');
        if (errorEl) {
            errorEl.textContent = message;
            errorEl.classList.remove('hidden');
        }
        return false;
    }

    clearFieldError(field);
    return true;
}

function clearFieldError(field) {
    field.classList.remove('invalid');
    field.removeAttribute('aria-invalid');
    const errorEl = $(`#${field.id}-error`);
    if (errorEl) {
        errorEl.textContent = '';
        errorEl.classList.add('hidden');
    }
}

function showBanner(type, message) {
    const banner = $('#form-banner');
    if (!banner) return;

    const styles =
        type === 'success'
            ? 'bg-green-900/30 border border-green-500/50 text-green-400'
            : 'bg-red-900/30 border border-red-500/50 text-red-400';

    banner.className = `mb-6 rounded-lg p-4 text-sm ${styles}`;
    banner.textContent = message;
    banner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function submitBooking(data) {
    // Placeholder for a real backend integration, e.g.:
    //   return fetch('/api/bookings', {
    //     method: 'POST',
    //     headers: { 'Content-Type': 'application/json' },
    //     body: JSON.stringify(data),
    //   });
    return Promise.resolve(data);
}

/* ======================= 7. Misc ======================= */

function initFooterYear() {
    const el = $('#footer-year');
    if (el) el.textContent = new Date().getFullYear();
}
