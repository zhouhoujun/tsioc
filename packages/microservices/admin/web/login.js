(function () {
    var params = new URLSearchParams(location.search);
    // Derive the mount prefix from the login page itself so custom
    // `--prefix` deployments post to the matching auth route.
    var base = (location.pathname || '').replace(/\/[^/]*$/, '');
    if (!base || base === '/') base = '';
    var fallback = base + '/';
    var redirect = params.get('redirect') || fallback;
    if (redirect.charAt(0) !== '/' || redirect.indexOf('//') === 0 || redirect.indexOf(fallback) !== 0) {
        redirect = fallback;
    }
    var zh = String(navigator.language || '').toLowerCase().startsWith('zh');
    document.documentElement.lang = zh ? 'zh-CN' : 'en';
    document.getElementById('title').textContent = zh ? '登录网关管理台' : 'Sign in to Gateway Admin';
    document.getElementById('desc').textContent = zh
        ? '网关管理 API 已启用保护，请使用组织账号继续。'
        : 'The gateway management API is protected. Use your organization account to continue.';
    document.getElementById('sso').textContent = zh ? '使用 SSO 登录' : 'Sign in with SSO';
    document.getElementById('footer').textContent = zh ? '网关管理台 · OAuth2 / OIDC' : 'Gateway admin · OAuth2 / OIDC';
    if (params.get('error')) {
        document.getElementById('error').textContent = zh
            ? '登录失败，请重试。'
            : 'Authentication failed. Please try again.';
    }
    document.getElementById('sso').addEventListener('click', function () {
        document.getElementById('error').textContent = '';
        location.href = base + '/auth/login?redirect=' + encodeURIComponent(redirect);
    });
})();
