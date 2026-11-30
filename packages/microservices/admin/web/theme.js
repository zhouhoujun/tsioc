(function () {
    try {
        var theme = localStorage.getItem('tsdi-gateway-admin-theme');
        document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
        var locale = localStorage.getItem('tsdi-gateway-admin-locale');
        if (locale) document.documentElement.setAttribute('lang', locale);
    } catch (e) { /* storage may be unavailable */ }
})();
