(function () {
    try {
        var el = document.getElementById('__TSDI_ADMIN_SESSION__');
        if (!el) {
            return;
        }
        var json = el.textContent;
        if (json) {
            globalThis.__TSDI_ADMIN_SESSION__ = JSON.parse(json);
        }
    } catch (e) { /* ignore malformed bootstrap data */ }
})();
