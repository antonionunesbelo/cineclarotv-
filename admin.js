(function () {
    "use strict";
    const loginView = document.getElementById("loginView");
    const dashboardView = document.getElementById("dashboardView");
    const loginForm = document.getElementById("loginForm");
    const loginMessage = document.getElementById("loginMessage");
    const dashboardMessage = document.getElementById("dashboardMessage");
    let currentPeriod = "30";
    const requestedReturn = new URLSearchParams(location.search).get("returnTo");
    const safeReturn = ["importador-curadoria.html", "importador-curadoria"].includes(requestedReturn) ? requestedReturn : "";

    const labels = { "/index.html": "Página inicial", "/curadoria.html": "Curadoria", "/guia-curadoria.html": "Guia completo da Curadoria", "/mais-conteudos.html": "Mais conteúdos", "/importador-curadoria.html": "Atualizar Curadoria" };
    const format = new Intl.NumberFormat("pt-BR");

    async function api(path, options) {
        const response = await fetch(path, Object.assign({ credentials: "same-origin" }, options));
        const data = await response.json().catch(function () { return {}; });
        if (!response.ok) { const error = new Error(data.message || "Não foi possível concluir."); error.status = response.status; throw error; }
        return data;
    }

    function barList(targetId, items, labelKey) {
        const target = document.getElementById(targetId);
        if (!items.length) { target.innerHTML = '<p class="empty">Ainda não há dados neste período.</p>'; return; }
        const max = Math.max.apply(null, items.map(function (item) { return item.total; }));
        target.innerHTML = items.map(function (item) {
            const rawLabel = item[labelKey] || "Não identificado";
            const label = labelKey === "page_path" ? (labels[rawLabel] || rawLabel) : rawLabel;
            return '<div class="bar-row"><span>' + escapeHtml(label) + '</span><div class="bar-track"><div class="bar-fill" style="width:' + Math.max(3, item.total / max * 100) + '%"></div></div><b>' + format.format(item.total) + '</b></div>';
        }).join("");
    }

    function escapeHtml(value) { const node = document.createElement("span"); node.textContent = value; return node.innerHTML; }

    function render(data) {
        const summary = [
            ["Pessoas", data.summary.visitors], ["Visitas", data.summary.sessions], ["Páginas vistas", data.summary.views], ["Curadoria + guia", data.summary.curadoria]
        ];
        document.getElementById("summaryGrid").innerHTML = summary.map(function (item) { return '<article class="metric"><span>' + item[0] + '</span><strong>' + format.format(item[1]) + '</strong></article>'; }).join("");
        barList("pagesList", data.pages, "page_path");
        barList("devicesList", data.devices, "device");
        const locations = document.getElementById("locationsList");
        locations.innerHTML = data.locations.length ? data.locations.map(function (item) { return '<div class="location-row"><span>' + escapeHtml((item.city || "Não identificada") + " · " + (item.state || "UF não identificada")) + '</span><b>' + format.format(item.total) + '</b></div>'; }).join("") : '<p class="empty">Ainda não há dados neste período.</p>';
        const maxDay = Math.max(1, ...data.daily.map(function (item) { return item.total; }));
        document.getElementById("dailyChart").innerHTML = data.daily.length ? data.daily.map(function (item) { const parts = item.day.split("-"); return '<div class="day" title="' + format.format(item.total) + ' acessos"><div class="day-bar" style="height:' + Math.max(2, item.total / maxDay * 145) + 'px"></div><small>' + parts[2] + '/' + parts[1] + '</small></div>'; }).join("") : '<p class="empty">Ainda não há dados neste período.</p>';
    }

    async function loadMetrics() {
        dashboardMessage.textContent = "Atualizando dados…";
        try { render(await api("/api/admin/metrics?period=" + currentPeriod)); dashboardMessage.textContent = ""; }
        catch (error) { if (error.status === 401) showLogin(); else dashboardMessage.textContent = error.message; }
    }

    function showLogin() { dashboardView.hidden = true; loginView.hidden = false; }
    function showDashboard() {
        if (safeReturn) { window.location.replace(safeReturn); return; }
        loginView.hidden = true; dashboardView.hidden = false; loadMetrics();
    }

    loginForm.addEventListener("submit", async function (event) {
        event.preventDefault(); loginMessage.textContent = "Verificando…";
        const username = document.getElementById("username").value;
        const password = document.getElementById("password").value;
        try { await api("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: username, password: password }) }); loginForm.reset(); loginMessage.textContent = ""; showDashboard(); }
        catch (error) { loginMessage.textContent = error.message; }
    });
    document.getElementById("logoutButton").addEventListener("click", async function () { await api("/api/admin/logout", { method: "POST" }).catch(function () {}); showLogin(); });
    document.querySelectorAll("[data-period]").forEach(function (button) { button.addEventListener("click", function () { document.querySelectorAll("[data-period]").forEach(function (item) { item.classList.remove("active"); }); button.classList.add("active"); currentPeriod = button.dataset.period; loadMetrics(); }); });
    api("/api/admin/session").then(showDashboard).catch(showLogin);
})();
