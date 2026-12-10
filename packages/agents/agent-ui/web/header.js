(function () {
    var STORAGE_KEY = 'tsdi-agent-web-token';
    var sessionProjects = {};

    function encodeSegment(value) {
        var bytes = new TextEncoder().encode(String(value || ''));
        var binary = '';
        for (var index = 0; index < bytes.length; index++) binary += String.fromCharCode(bytes[index]);
        return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
    }

    function sessionRoute(pathname) {
        var match = /^\/server\/([^/]+)\/session\/([^/]+)\/?$/.exec(String(pathname || ''));
        if (!match) return null;
        try {
            return { project: match[1], sessionId: decodeURIComponent(match[2]) };
        } catch (error) {
            return null;
        }
    }

    var rpc = window.__TSDI_AGENT_WEB_CLIENT__.requestAgentWebRpc;

    function formatAge(updatedAt) {
        var minutes = Math.floor(Math.max(0, Date.now() - Number(updatedAt || 0)) / 60000);
        if (minutes < 1) return '<1m';
        if (minutes < 60) return minutes + 'm';
        var hours = Math.floor(minutes / 60);
        if (hours < 24) return hours + 'h';
        var days = Math.floor(hours / 24);
        if (days < 7) return days + 'd';
        return new Date(updatedAt).toISOString().slice(0, 10);
    }

    /** Prefer the durable token so a redeemed one-time code survives a new tab. */
    function readStoredToken() {
        try {
            var stored = window.localStorage.getItem(STORAGE_KEY);
            if (stored) return stored;
        } catch (error) {
            // Storage can be disabled; fall back to the per-tab store.
        }
        try {
            return window.sessionStorage.getItem(STORAGE_KEY) || '';
        } catch (error) {
            return '';
        }
    }

    function storeToken(token) {
        if (!token) return;
        try {
            window.localStorage.setItem(STORAGE_KEY, token);
        } catch (error) {
            // Keep the session token when durable storage is unavailable.
        }
        try {
            window.sessionStorage.setItem(STORAGE_KEY, token);
        } catch (error) {
            // The console reports the RPC error when the token cannot persist.
        }
    }

    /** Redeem a one-time pairing code, then hand the token to the console. */
    async function configure() {
        var params = new URLSearchParams(window.location.search);
        var token = readStoredToken();
        var pair = params.get('pair');
        if (pair) {
            try {
                var redeemed = await fetch(window.location.origin + '/api/pair', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ code: pair })
                });
                if (redeemed.ok) {
                    var payload = await redeemed.json();
                    token = payload.token || '';
                    storeToken(token);
                }
            } catch (error) {
                // The console still loads and reports the RPC error (expired code).
            }
            params.delete('pair');
            var query = params.toString();
            window.history.replaceState(null, '', window.location.pathname + (query ? '?' + query : ''));
        }
        var route = sessionRoute(window.location.pathname);
        return {
            baseUrl: (window.__TSDI_AGENT_WEB_BASE_URL__ || window.location.origin || '').replace(/\/+$/, ''),
            token: token,
            sessionId: (route && route.sessionId) || params.get('session') || undefined,
            dialog: params.get('dialog') || undefined,
            pwa: true
        };
    }

    var headerBound = false;
    var refreshInFlight = false;

    function showSessions(config, select, status, sessions) {
        sessions.sort(function (left, right) {
            return (Number(right.lastActiveAt) || 0) - (Number(left.lastActiveAt) || 0);
        });
        var preferred = select.value || config.sessionId;
        select.textContent = '';
        sessions.forEach(function (session) {
            sessionProjects[session.id] = session.projectKey || session.projectId || 'workspace';
            var option = document.createElement('option');
            option.value = session.id;
            option.textContent = (session.title || session.summary || session.id) + '  ·  ' + formatAge(session.lastActiveAt);
            if (session.id === preferred) {
                option.selected = true;
            }
            select.appendChild(option);
        });
        if (!config.sessionId && sessions[0]) {
            config.sessionId = sessions[0].id;
            select.value = sessions[0].id;
        }
        if (status) {
            status.textContent = sessions.length + (sessions.length === 1 ? ' session' : ' sessions');
        }
    }

    /** Re-read the session list when the tab regains focus (terminal-created/renamed sessions). */
    async function refreshHeader(config) {
        if (refreshInFlight) {
            return;
        }
        var select = document.getElementById('agent-session-select');
        var status = document.getElementById('agent-header-status');
        if (!select) {
            return;
        }
        refreshInFlight = true;
        try {
            var sessions = (await rpc(config, 'session.list')) || [];
            showSessions(config, select, status, sessions);
        } catch (error) {
            if (status) {
                status.textContent = String((error && error.message) || error);
            }
        } finally {
            refreshInFlight = false;
        }
    }

    async function renderHeader(config) {
        var select = document.getElementById('agent-session-select');
        var addButton = document.getElementById('agent-session-new');
        var status = document.getElementById('agent-header-status');
        if (!select || !addButton) {
            return;
        }
        try {
            var sessions = (await rpc(config, 'session.list')) || [];
            if (!sessions.length) {
                // A fresh server has no sessions; give the console one to mount on.
                var created = await rpc(config, 'session.create');
                var createdId = created && (created.sessionId || created.id);
                if (createdId) {
                    sessions = [{ id: createdId, lastActiveAt: Date.now() }];
                    config.sessionId = createdId;
                    window.__TSDI_AGENT_WEB__.sessionId = createdId;
                }
            }
            showSessions(config, select, status, sessions);
            if (!headerBound) {
                headerBound = true;
                select.addEventListener('change', function () {
                    navigate(select.value);
                });
                addButton.addEventListener('click', async function () {
                    addButton.disabled = true;
                    try {
                        var createdSession = await rpc(config, 'session.create');
                        navigate(createdSession.sessionId || createdSession.id);
                    } catch (error) {
                        if (status) {
                            status.textContent = String((error && error.message) || error);
                        }
                        addButton.disabled = false;
                    }
                });
                window.addEventListener('focus', function () {
                    refreshHeader(config);
                });
                document.addEventListener('visibilitychange', function () {
                    if (!document.hidden) {
                        refreshHeader(config);
                    }
                });
            }
        } catch (error) {
            if (status) {
                status.textContent = String((error && error.message) || error);
            }
        }
    }

    function sessionUrl(sessionId) {
        var project = sessionProjects[sessionId] || 'workspace';
        return '/server/' + encodeSegment(project) + '/session/' + encodeURIComponent(sessionId);
    }

    function navigate(sessionId) {
        window.location.href = sessionUrl(sessionId);
    }

    // Test/automation hook: the page itself never needs this.
    window.__TSDI_AGENT_WEB_HEADER__ = { sessionUrl: sessionUrl, formatAge: formatAge };

    configure().then(function (config) {
        window.__TSDI_AGENT_WEB__ = config;
        renderHeader(config).then(function () {
            var script = document.createElement('script');
            script.type = 'module';
            script.src = './dist/agent-console.js';
            document.body.appendChild(script);
        });
    });
})();
