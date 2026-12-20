'use strict';

/*
 * Progressive enhancement for the customer pages. Every page still works
 * without JS (links and GET forms); this adds the brand → model picker,
 * instant filtering on /cars, carousel buttons and the package selector.
 */

// ── Vehicle finder: [data-finder] with brand/model selects + go buttons ──
function initFinder(root) {
    const dataEl = root.querySelector('[data-finder-data]');
    if (!dataEl) return;
    const cars = JSON.parse(dataEl.textContent);
    const brandSel = root.querySelector('[data-finder-brand]');
    const modelSel = root.querySelector('[data-finder-model]');
    const goButtons = root.querySelectorAll('[data-finder-go]');

    const brands = [];
    cars.forEach((c) => {
        if (!brands.some((b) => b.slug === c.brand)) brands.push({ slug: c.brand, name: c.brandName });
    });
    brands.forEach((b) => brandSel.add(new Option(b.name, b.slug)));

    const setModels = (brand) => {
        modelSel.length = 1;
        cars.filter((c) => c.brand === brand).forEach((c) => modelSel.add(new Option(c.model, c.slug)));
        modelSel.disabled = !brand;
    };
    const sync = () => goButtons.forEach((btn) => (btn.disabled = !modelSel.value));

    brandSel.addEventListener('change', () => {
        setModels(brandSel.value);
        sync();
        if (brandSel.value) modelSel.focus();
    });
    modelSel.addEventListener('change', sync);

    // Preselect (e.g. the spares page showing parts for a chosen car).
    const selected = cars.find((c) => c.slug === root.dataset.finderSelected);
    if (selected) {
        brandSel.value = selected.brand;
        setModels(selected.brand);
        modelSel.value = selected.slug;
    }
    sync();

    goButtons.forEach((btn) =>
        btn.addEventListener('click', (e) => {
            e.preventDefault();
            if (modelSel.value) window.location.href = btn.dataset.finderGo.replace('{slug}', encodeURIComponent(modelSel.value));
        })
    );
    // Enter in a select submits the form → use the first go button.
    root.addEventListener('submit', (e) => {
        e.preventDefault();
        goButtons[0]?.click();
    });
}

// ── /cars instant filter ──
function initCarFilter(root) {
    const q = root.querySelector('[data-filter-q]');
    const body = root.querySelector('[data-filter-body]');
    const brandChips = root.querySelectorAll('[data-filter-brand]');
    const sections = document.querySelectorAll('[data-brand-section]');
    const empty = document.querySelector('[data-filter-empty]');
    const count = document.querySelector('[data-filter-count]');
    let brand = root.dataset.initialBrand || '';

    const apply = () => {
        const term = q.value.trim().toLowerCase();
        let visible = 0;
        sections.forEach((section) => {
            let shown = 0;
            section.querySelectorAll('.js-car').forEach((card) => {
                const ok =
                    (!brand || card.dataset.brand === brand) &&
                    (!body.value || card.dataset.body === body.value) &&
                    (!term || card.dataset.name.includes(term));
                card.closest('[data-card-wrap]').hidden = !ok;
                if (ok) shown++;
            });
            section.hidden = shown === 0;
            visible += shown;
        });
        brandChips.forEach((chip) => {
            const active = chip.dataset.filterBrand === brand;
            chip.classList.toggle('chip-active', active);
            chip.setAttribute('aria-pressed', String(active));
        });
        empty.hidden = visible > 0;
        count.textContent = visible;

        const params = new URLSearchParams();
        if (brand) params.set('brand', brand);
        if (body.value) params.set('body', body.value);
        if (term) params.set('q', term);
        history.replaceState(null, '', params.toString() ? `?${params}` : location.pathname);
    };

    brandChips.forEach((chip) =>
        chip.addEventListener('click', (e) => {
            e.preventDefault();
            brand = chip.dataset.filterBrand;
            apply();
        })
    );
    q.addEventListener('input', apply);
    body.addEventListener('change', apply);
    root.addEventListener('submit', (e) => e.preventDefault());
    document.querySelector('[data-filter-reset]')?.addEventListener('click', () => {
        brand = '';
        q.value = '';
        body.value = '';
        apply();
    });
    apply();
}

// ── Service package radio cards: keep the submit button's price in sync ──
function initPackages(form) {
    const label = form.querySelector('[data-package-total]');
    const update = () => {
        const checked = form.querySelector('input[name="package"]:checked');
        if (checked && label) label.textContent = checked.dataset.price;
    };
    form.querySelectorAll('input[name="package"]').forEach((r) => r.addEventListener('change', update));
    update();
}

document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-finder]').forEach(initFinder);
    document.querySelectorAll('[data-car-filter]').forEach(initCarFilter);
    document.querySelectorAll('[data-packages]').forEach(initPackages);

    // Carousel arrow buttons.
    document.querySelectorAll('[data-scroll]').forEach((btn) =>
        btn.addEventListener('click', () => {
            const row = document.querySelector(btn.dataset.scroll);
            row?.scrollBy({ left: Number(btn.dataset.dir) * row.clientWidth * 0.8, behavior: 'smooth' });
        })
    );

    // Close <details> menus on outside click / Escape.
    const closeMenus = (except) =>
        document.querySelectorAll('details[open]').forEach((d) => d !== except && d.removeAttribute('open'));
    document.addEventListener('click', (e) => closeMenus(e.target.closest('details')));
    document.addEventListener('keydown', (e) => e.key === 'Escape' && closeMenus(null));
});
