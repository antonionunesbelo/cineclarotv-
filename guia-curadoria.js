(function () {
    "use strict";

    function previewDataFromWindow() {
        if (!new URLSearchParams(window.location.search).has("preview")) return null;
        try {
            if (window.name.startsWith("CINECLARO_GUIDE_PREVIEW:")) {
                return JSON.parse(window.name.slice("CINECLARO_GUIDE_PREVIEW:".length));
            }
            const saved = localStorage.getItem("cineclaro_guide_preview");
            return saved ? JSON.parse(saved) : null;
        } catch (_) {
            return null;
        }
    }

    const previewData = previewDataFromWindow();
    const data = previewData?.items?.length ? previewData : window.CURADORIA_GUIDE_DATA;
    if (!data?.items?.length) return;

    const elements = {
        previewBanner: document.getElementById("guidePreviewBanner"),
        edition: document.getElementById("guideEdition"),
        editionInline: document.getElementById("guideEditionInline"),
        totalSeal: document.getElementById("guideTotalSeal"),
        summaryTotal: document.getElementById("summaryTotal"),
        summaryConfirmed: document.getElementById("summaryConfirmed"),
        summaryComplete: document.getElementById("summaryComplete"),
        summaryReview: document.getElementById("summaryReview"),
        resultCount: document.getElementById("guideResultCount"),
        search: document.getElementById("guideSearch"),
        platform: document.getElementById("guidePlatformFilter"),
        genre: document.getElementById("guideGenreFilter"),
        status: document.getElementById("guideStatusFilter"),
        weekButtons: document.getElementById("guideWeekButtons"),
        clear: document.getElementById("guideClearFilters"),
        emptyClear: document.getElementById("guideEmptyClear"),
        grid: document.getElementById("guideGrid"),
        loadMoreWrap: document.getElementById("guideLoadMoreWrap"),
        loadMore: document.getElementById("guideLoadMore"),
        showingCount: document.getElementById("guideShowingCount"),
        empty: document.getElementById("guideEmpty"),
        dialog: document.getElementById("guideDetailsDialog"),
        footerEdition: document.getElementById("guideFooterEdition"),
    };

    function inferredWeeks(item) {
        const declared = Array.isArray(item.weeks) ? item.weeks.filter(Number.isFinite) : item.week ? [item.week] : [];
        if (declared.length) return [...new Set(declared)];

        const monthLength = 30;
        const text = normalize([item.date, item.recurrence, item.roadmap?.date].filter(Boolean).join(" "));
        if (!text) return [];
        if (/(todo o mes|todo mes|durante todo|todos os dias|diariamente|segundas|tercas|quartas|quintas|sextas|sabados|domingos|semanal)/.test(text)) {
            return [1, 2, 3, 4, 5];
        }

        const days = new Set();
        const slashDates = text.matchAll(/(?:^|\D)([0-2]?\d|3[01])\s*\/\s*(?:0?9|set(?:embro)?)(?=\D|$)/g);
        for (const match of slashDates) days.add(Number(match[1]));
        const writtenDates = text.matchAll(/(?:^|\D)([0-2]?\d|3[01])(?:o|º)?\s+de\s+setembro/g);
        for (const match of writtenDates) days.add(Number(match[1]));

        return [...days]
            .filter(day => day >= 1 && day <= monthLength)
            .map(day => Math.ceil(day / 7))
            .filter(week => week >= 1 && week <= 5)
            .filter((week, index, values) => values.indexOf(week) === index);
    }

    const availableWeeks = Array.isArray(data.weeks) && data.weeks.length
        ? data.weeks
        : [...new Set(data.items.flatMap(inferredWeeks))].sort((a, b) => a - b).map(number => ({ number, label: `Semana ${String(number).padStart(2, "0")}` }));
    const defaultWeek = availableWeeks.some(week => week.number === 1) ? "1" : availableWeeks[0] ? String(availableWeeks[0].number) : "all";
    let selectedWeek = defaultWeek;
    const pageSize = 12;
    let visibleLimit = pageSize;
    const posterCache = new Map();

    const itemById = new Map(data.items.map(item => [item.id, item]));
    const statusLabels = {
        confirmed: "Confirmado no calendário",
        "curadoria-only": "Somente na Curadoria",
        review: "Revisar informação",
    };
    const completenessLabels = {
        complete: "Informação editorial completa",
        partial: "Informação editorial parcial",
        basic: "Informação editorial básica",
    };

    function escapeHtml(value) {
        return String(value ?? "")
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#039;");
    }

    function normalize(value) {
        return String(value ?? "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .toLowerCase();
    }

    function uniqueSorted(field) {
        return [...new Set(data.items.map(item => item[field]).filter(Boolean))]
            .sort((a, b) => a.localeCompare(b, "pt-BR"));
    }

    function fillSelect(select, values) {
        select.insertAdjacentHTML("beforeend", values.map(value => `<option value="${escapeHtml(value)}">${escapeHtml(value)}</option>`).join(""));
    }

    function renderEdition() {
        const summary = data.summary || {};
        elements.previewBanner.hidden = !previewData;
        elements.edition.textContent = data.edition;
        elements.editionInline.textContent = data.edition;
        const navEdition = document.getElementById("guideNavEdition");
        if (navEdition) navEdition.textContent = `${data.edition} em vigor`;
        elements.totalSeal.textContent = Number(summary.total || data.items.length).toLocaleString("pt-BR");
        elements.summaryTotal.textContent = Number(summary.total || data.items.length).toLocaleString("pt-BR");
        elements.summaryConfirmed.textContent = Number(summary.confirmed || 0).toLocaleString("pt-BR");
        elements.summaryComplete.textContent = Number(summary.complete || 0).toLocaleString("pt-BR");
        elements.summaryReview.textContent = Number(summary.review || 0).toLocaleString("pt-BR");
        elements.footerEdition.textContent = `Cruzamento: Curadoria + ROADMAP · ${data.edition}.`;
    }

    function searchableText(item) {
        return normalize([
            item.title,
            item.partner,
            item.platform,
            item.genre,
            item.synopsis,
            item.insight,
            item.tips,
            item.roadmap?.reference,
        ].filter(Boolean).join(" "));
    }

    function filteredItems() {
        const query = normalize(elements.search.value.trim());
        const platform = elements.platform.value;
        const genre = elements.genre.value;
        const status = elements.status.value;
        return data.items.filter(item => {
            const itemWeeks = inferredWeeks(item);
            if (selectedWeek === "undated" && itemWeeks.length) return false;
            if (!["all", "undated"].includes(selectedWeek) && !itemWeeks.includes(Number(selectedWeek))) return false;
            if (query && !searchableText(item).includes(query)) return false;
            if (platform !== "all" && item.platform !== platform) return false;
            if (genre !== "all" && item.genre !== genre) return false;
            if (status !== "all" && item.roadmap?.status !== status) return false;
            return true;
        });
    }

    function weekLabel(item) {
        const weeks = inferredWeeks(item);
        if (!weeks.length) return "Sem semana definida";
        return `${weeks.length > 1 ? "Semanas" : "Semana"} ${weeks.map(number => String(number).padStart(2, "0")).join(" e ")}`;
    }

    function renderWeekButtons() {
        const undated = data.items.filter(item => !inferredWeeks(item).length).length;
        const buttons = availableWeeks.map(week => {
            const count = Number(week.count ?? data.items.filter(item => inferredWeeks(item).includes(week.number)).length);
            return `<button type="button" class="${selectedWeek === String(week.number) ? "active" : ""}" data-guide-week="${week.number}" aria-pressed="${selectedWeek === String(week.number)}"><span>${escapeHtml(week.label || `Semana ${String(week.number).padStart(2, "0")}`)}</span><small>${count} conteúdos</small></button>`;
        });
        if (undated) buttons.push(`<button type="button" class="${selectedWeek === "undated" ? "active" : ""}" data-guide-week="undated" aria-pressed="${selectedWeek === "undated"}"><span>Sem semana</span><small>${undated} conteúdos</small></button>`);
        buttons.push(`<button type="button" class="${selectedWeek === "all" ? "active" : ""}" data-guide-week="all" aria-pressed="${selectedWeek === "all"}"><span>Todos</span><small>${data.items.length} conteúdos</small></button>`);
        elements.weekButtons.innerHTML = buttons.join("");
    }

    function shortText(value, limit = 180) {
        const text = String(value || "").trim();
        if (text.length <= limit) return text;
        return `${text.slice(0, limit).trim()}…`;
    }

    function cardMarkup(item) {
        const status = item.roadmap?.status || "curadoria-only";
        const date = item.date || item.roadmap?.date || "Data não informada";
        const description = item.synopsis || item.insight || "A Curadoria ainda não forneceu um resumo para este conteúdo.";
        const rank = Number(item.rank) < 99 ? `<span class="guide-rank">#${Number(item.rank)}</span>` : "";
        return `
            <article class="guide-card light-burst-card" data-guide-card="${escapeHtml(item.id)}">
                <span class="card-light-burst" aria-hidden="true"></span>
                <button type="button" data-guide-id="${escapeHtml(item.id)}" aria-label="Ver informações de ${escapeHtml(item.title)}">
                    <span class="guide-card-watermark" aria-hidden="true"></span>
                    <span class="guide-card-topline">
                        <span class="guide-status ${escapeHtml(status)}"><i aria-hidden="true"></i>${escapeHtml(statusLabels[status])}</span>
                        ${rank}
                    </span>
                    <span class="guide-card-service">${escapeHtml(item.platform)}</span>
                    <strong>${escapeHtml(item.title)}</strong>
                    <span class="guide-card-description">${escapeHtml(shortText(description))}</span>
                    <span class="guide-card-meta">
                        <span>${escapeHtml(weekLabel(item))}</span>
                        <span>${escapeHtml(item.genre)}</span>
                        <span>${escapeHtml(date)}</span>
                        ${item.time ? `<span>${escapeHtml(item.time)}</span>` : ""}
                    </span>
                    <span class="guide-card-footer">
                        <small>${escapeHtml(completenessLabels[item.completeness] || completenessLabels.basic)}</small>
                        <b>Ver ficha completa →</b>
                    </span>
                </button>
            </article>`;
    }

    function posterSearchTitle(title) {
        return String(title || "").replace(/\s*\([^)]*\)/g, "").replace(/\s*[-–—]\s*temporada\s*\d+.*$/i, "").trim();
    }

    async function findPoster(item) {
        const cacheKey = String(item.id);
        if (posterCache.has(cacheKey)) return posterCache.get(cacheKey);
        const request = (async () => {
            if (!window.CineCatalog?.api) return "";
            try {
                const result = await window.CineCatalog.api("/search/multi", { query: posterSearchTitle(item.title), include_adult: "false" });
                const match = (result.results || []).find(entry => entry.poster_path && (entry.media_type === "movie" || entry.media_type === "tv"));
                return match?.poster_path ? `https://image.tmdb.org/t/p/w500${match.poster_path}` : "";
            } catch {
                return "";
            }
        })();
        posterCache.set(cacheKey, request);
        return request;
    }

    async function hydrateVisiblePosters(items) {
        const visible = items.slice(0, visibleLimit);
        await Promise.all(visible.map(async item => {
            const imageUrl = await findPoster(item);
            if (!imageUrl) return;
            const target = elements.grid.querySelector(`[data-guide-id="${CSS.escape(String(item.id))}"] .guide-card-watermark`);
            if (target) target.innerHTML = `<img src="${escapeHtml(imageUrl)}" alt="" loading="lazy">`;
        }));
    }

    function renderGrid() {
        const items = filteredItems();
        const total = data.items.length;
        const visibleItems = items.slice(0, visibleLimit);
        elements.resultCount.textContent = items.length === total
            ? `${total.toLocaleString("pt-BR")} conteúdos`
            : `${items.length.toLocaleString("pt-BR")} de ${total.toLocaleString("pt-BR")} · ${selectedWeek === "all" ? "Todos" : selectedWeek === "undated" ? "Sem semana" : `Semana ${String(selectedWeek).padStart(2, "0")}`}`;
        elements.grid.innerHTML = visibleItems.map(cardMarkup).join("");
        elements.grid.hidden = !items.length;
        elements.loadMoreWrap.hidden = !items.length || visibleItems.length >= items.length;
        elements.showingCount.textContent = `Mostrando ${visibleItems.length.toLocaleString("pt-BR")} de ${items.length.toLocaleString("pt-BR")} conteúdos desta seleção`;
        elements.empty.hidden = Boolean(items.length);
        void hydrateVisiblePosters(items);
    }

    function detailFact(label, value) {
        if (!value || value === "—") return "";
        return `<span><small>${escapeHtml(label)}</small><strong>${escapeHtml(value)}</strong></span>`;
    }

    function detailSection(title, value, className = "") {
        if (!value) return "";
        return `<section class="guide-detail-section ${escapeHtml(className)}"><h3>${escapeHtml(title)}</h3><p>${escapeHtml(value)}</p></section>`;
    }

    function safeImdbLink(item) {
        if (!/^https?:\/\//i.test(item.imdbUrl || "")) return "";
        return `<a class="guide-imdb-link" href="${escapeHtml(item.imdbUrl)}" target="_blank" rel="noopener noreferrer">Abrir referência no IMDb ↗</a>`;
    }

    function triggerDialogBurst() {
        elements.dialog.classList.remove("details-light-burst");
        void elements.dialog.offsetWidth;
        elements.dialog.classList.add("details-light-burst");
        window.setTimeout(() => elements.dialog.classList.remove("details-light-burst"), 1000);
    }

    function openDetail(item) {
        const roadmap = item.roadmap || { status: "curadoria-only" };
        const status = roadmap.status || "curadoria-only";
        const roadmapMessage = status === "confirmed"
            ? `Este título também foi localizado no calendário ROADMAP${roadmap.date ? ` em ${roadmap.date}` : ""}${roadmap.service ? `, na linha ${roadmap.service}` : ""}. A data principal continua sendo a informada pela Curadoria.`
            : status === "review"
                ? "Esta linha reúne mais de um conteúdo e foi mantida no guia, mas precisa de conferência antes de uso definitivo."
                : "Este título está presente na aba Curadoria, mas não foi localizado automaticamente no calendário ROADMAP. Isso não invalida a informação editorial.";
        elements.dialog.querySelector(".dialog-content").innerHTML = `
            <button class="modal-close-btn" type="button" data-action="close-guide-dialog" aria-label="Fechar detalhes">×</button>
            <div class="guide-detail">
                <div class="guide-detail-heading">
                    <span class="guide-status ${escapeHtml(status)}"><i aria-hidden="true"></i>${escapeHtml(statusLabels[status])}</span>
                    <span class="guide-detail-service">${escapeHtml(item.platform)}</span>
                    <h2 id="guideDetailsTitle">${escapeHtml(item.title)}</h2>
                    <div class="guide-detail-tags">
                        <span>${escapeHtml(item.genre)}</span>
                        ${Number(item.rank) < 99 ? `<span>Prioridade #${Number(item.rank)}</span>` : ""}
                        <span>${escapeHtml(completenessLabels[item.completeness] || completenessLabels.basic)}</span>
                    </div>
                </div>

                <div class="guide-detail-facts">
                    ${detailFact("Parceiro", item.partner)}
                    ${detailFact("Canal ou serviço", item.platform)}
                    ${detailFact("Número do canal", item.channelNumber)}
                    ${detailFact("Semana da edição", weekLabel(item))}
                    ${detailFact("Data", item.date)}
                    ${detailFact("Horário", item.time)}
                    ${detailFact("Recorrência", item.recurrence)}
                    ${detailFact("Formato VOD", item.format)}
                    ${detailFact("Livestreaming", item.live)}
                    ${detailFact("Entrada no NOW", item.vodEntry)}
                    ${detailFact("Conteúdo anterior no NOW", item.previousNow)}
                    ${detailFact("Nota informada", item.imdb !== "—" ? `${item.imdb} IMDb` : "")}
                </div>

                ${detailSection("Sinopse", item.synopsis || "Sinopse ainda não fornecida pela Curadoria.")}
                ${detailSection("Insights e referências", item.insight, "editorial")}
                ${detailSection("Dicas e curiosidades", item.tips, "tips")}
                ${detailSection("Caminho de acesso", item.path)}
                ${safeImdbLink(item)}

                <section class="guide-roadmap-panel ${escapeHtml(status)}">
                    <span>Cruzamento com o calendário</span>
                    <strong>${escapeHtml(statusLabels[status])}</strong>
                    <p>${escapeHtml(roadmapMessage)}</p>
                    ${roadmap.reference ? `<details><summary>Ver texto encontrado no ROADMAP</summary><p>${escapeHtml(roadmap.reference)}</p></details>` : ""}
                </section>
                <p class="guide-detail-source">Fonte: ${escapeHtml(data.sourceSheets?.editorial || "aba Curadoria")} + ${escapeHtml(data.sourceSheets?.roadmap || "aba ROADMAP")} · ${escapeHtml(data.edition)}.</p>
            </div>`;
        if (!elements.dialog.open) elements.dialog.showModal();
        document.body.classList.add("modal-open");
        triggerDialogBurst();
    }

    function triggerCardBurst(card, callback) {
        const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
        if (!card || card.classList.contains("card-opening")) return;
        card.classList.add("card-opening");
        card.classList.remove("light-burst-active");
        void card.offsetWidth;
        card.classList.add("light-burst-active");
        window.setTimeout(callback, reducedMotion ? 0 : 340);
        window.setTimeout(() => card.classList.remove("light-burst-active", "card-opening"), reducedMotion ? 0 : 760);
    }

    function closeDialog() {
        elements.dialog.close();
        document.body.classList.remove("modal-open");
    }

    function clearFilters() {
        elements.search.value = "";
        elements.platform.value = "all";
        elements.genre.value = "all";
        elements.status.value = "all";
        selectedWeek = defaultWeek;
        visibleLimit = pageSize;
        renderWeekButtons();
        renderGrid();
        elements.search.focus();
    }

    document.addEventListener("click", event => {
        const weekButton = event.target.closest("[data-guide-week]");
        if (weekButton) {
            selectedWeek = weekButton.dataset.guideWeek;
            visibleLimit = pageSize;
            renderWeekButtons();
            renderGrid();
            return;
        }

        const opener = event.target.closest("[data-guide-id]");
        if (opener) {
            const item = itemById.get(opener.dataset.guideId);
            if (item) triggerCardBurst(opener.closest(".guide-card"), () => openDetail(item));
            return;
        }
        if (event.target.closest("[data-action='close-guide-dialog']")) closeDialog();
    });
    elements.dialog.addEventListener("click", event => {
        if (event.target === elements.dialog) closeDialog();
    });
    elements.dialog.addEventListener("close", () => document.body.classList.remove("modal-open"));
    [elements.platform, elements.genre, elements.status].forEach(select => select.addEventListener("change", () => { visibleLimit = pageSize; renderGrid(); }));
    elements.search.addEventListener("input", () => { visibleLimit = pageSize; renderGrid(); });
    elements.loadMore.addEventListener("click", () => { visibleLimit += pageSize; renderGrid(); });
    elements.clear.addEventListener("click", clearFilters);
    elements.emptyClear.addEventListener("click", clearFilters);

    fillSelect(elements.platform, uniqueSorted("platform"));
    fillSelect(elements.genre, uniqueSorted("genre"));
    renderEdition();
    renderWeekButtons();
    renderGrid();
})();
