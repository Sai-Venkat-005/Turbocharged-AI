'use strict';

document.addEventListener('DOMContentLoaded', () => {
    // Destructive actions ask first.
    document.querySelectorAll('form.js-confirm').forEach((form) => {
        form.addEventListener('submit', (event) => {
            const message = form.dataset.confirm || 'Are you sure?';
            if (!window.confirm(message)) {
                event.preventDefault();
            }
        });
    });

    // Spare-part fitment picker: filter, per-brand "select all", live count.
    document.querySelectorAll('[data-fit-picker]').forEach((picker) => {
        const boxes = picker.querySelectorAll('input[name="car_ids"]');
        const count = picker.querySelector('[data-fit-count]');
        const updateCount = () => (count.textContent = [...boxes].filter((b) => b.checked).length);

        picker.querySelector('[data-fit-filter]').addEventListener('input', (e) => {
            const term = e.target.value.trim().toLowerCase();
            picker.querySelectorAll('[data-fit-group]').forEach((group) => {
                let shown = 0;
                group.querySelectorAll('[data-fit-item]').forEach((item) => {
                    const ok = !term || item.dataset.name.includes(term);
                    item.hidden = !ok;
                    if (ok) shown++;
                });
                group.hidden = shown === 0;
            });
        });

        picker.querySelectorAll('[data-fit-all]').forEach((btn) =>
            btn.addEventListener('click', () => {
                const items = [...btn.closest('[data-fit-group]').querySelectorAll('[data-fit-item]:not([hidden]) input')];
                const allOn = items.every((i) => i.checked);
                items.forEach((i) => (i.checked = !allOn));
                updateCount();
            })
        );

        boxes.forEach((b) => b.addEventListener('change', updateCount));
        updateCount();
    });
});
