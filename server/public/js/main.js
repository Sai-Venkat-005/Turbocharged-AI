'use strict';

document.addEventListener('DOMContentLoaded', () => {
    const menuBtn = document.getElementById('menu-btn');
    const mobileMenu = document.getElementById('mobile-menu');
    if (!menuBtn || !mobileMenu) return;

    const setOpen = (open) => {
        mobileMenu.classList.toggle('hidden', !open);
        menuBtn.setAttribute('aria-expanded', String(open));
    };

    menuBtn.addEventListener('click', () => {
        setOpen(menuBtn.getAttribute('aria-expanded') !== 'true');
    });

    document.addEventListener('click', (event) => {
        if (menuBtn.getAttribute('aria-expanded') !== 'true') return;
        if (mobileMenu.contains(event.target) || menuBtn.contains(event.target)) return;
        setOpen(false);
    });

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') setOpen(false);
    });
});
