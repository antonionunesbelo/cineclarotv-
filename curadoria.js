(function () {
    "use strict";

    const previewMode = new URLSearchParams(window.location.search).get("preview") === "1";
    let data = window.CURADORIA_DATA;
    if (previewMode) {
        try {
            const namedPreview = window.name.startsWith("CINECLARO_PREVIEW:")
                ? window.name.slice("CINECLARO_PREVIEW:".length)
                : "";
            const previewData = JSON.parse(namedPreview || localStorage.getItem("cineclaro_curadoria_preview") || "null");
            if (previewData?.edition && Array.isArray(previewData.highlights)) data = previewData;
            if (namedPreview) window.name = "";
        } catch (_) {
            // Mantém a edição publicada caso a prévia tenha expirado.
        }
    }
    const Catalog = window.CineCatalog;
    if (!data || !Catalog) return;

    const tmdbMatches = new Map();
    const itemIndex = new Map();
    let sportsFilter = "week";

    const elements = {
        featuredGrid: document.getElementById("featuredGrid"),
        moreHighlightsGrid: document.getElementById("moreHighlightsGrid"),
        sportsFeature: document.getElementById("sportsFeature"),
        sportsFilters: document.getElementById("sportsFilters"),
        sportsAgenda: document.getElementById("sportsAgenda"),
        sportsResultCount: document.getElementById("sportsResultCount"),
        liveGrid: document.getElementById("liveGrid"),
        editorialGrid: document.getElementById("editorialGrid"),
        dialog: document.getElementById("detailsDialog"),
    };

    function renderEditionCopy() {
        const monthName = String(data.edition || "").split(" ")[0] || "mês";
        document.title = `Curadoria ${data.edition || "mensal"} | CineClaro Premium`;
        document.getElementById("pageTitle").textContent = `O que merece atenção em ${monthName.toLowerCase()}`;
        document.getElementById("heroEdition").textContent = data.edition;
        const navEdition = document.getElementById("navEdition");
        if (navEdition) navEdition.textContent = `${data.edition} em vigor`;
        document.getElementById("imperdiveisTitle").innerHTML = `<span class="title-red-bar" aria-hidden="true"></span>Imperdíveis de ${Catalog.escapeHtml(monthName.toLowerCase())}`;
        document.getElementById("highlightCount").textContent = `Seleção mensal · ${Math.min(5, data.highlights.length)} títulos`;
        document.getElementById("sportsEdition").textContent = data.edition;
        document.getElementById("editorialCount").textContent = `${data.editorial.length} escolhas comentadas`;
        document.getElementById("footerEdition").textContent = `Seleção editorial: área de Curadoria · ${data.edition}.`;
        const previewBanner = document.getElementById("curadoriaPreviewBanner");
        if (previewMode && data !== window.CURADORIA_DATA) previewBanner.hidden = false;
    }

    function register(kind, id, item) {
        const key = `${kind}:${id}`;
        itemIndex.set(key, item);
        return key;
    }

    function posterMarkup(item, className = "card-poster") {
        return `
            <span class="poster-fallback" aria-hidden="true">${Catalog.escapeHtml(item.title.slice(0, 1).toUpperCase())}</span>
            <span class="curated-poster-slot" data-poster-for="${Catalog.escapeHtml(item.id)}"></span>`;
    }

    function compactCardMarkup(item, kind) {
        const key = register(kind, item.id, item);
        const subtitle = item.genre || item.format || item.priority;
        return `
            <article class="movie-card galaxy-glow curated-title-card">
                <span class="card-light-burst" aria-hidden="true"></span>
                <button class="card-open-button" type="button" data-curated-key="${Catalog.escapeHtml(key)}" aria-label="Ver detalhes de ${Catalog.escapeHtml(item.title)}">
                    <span class="card-poster-wrap">${posterMarkup(item)}</span>
                    <span class="card-info">
                        <span class="curated-card-eyebrow">${Catalog.escapeHtml(item.platform)}</span>
                        <span class="card-title-text">${Catalog.escapeHtml(item.title)}</span>
                        <span class="card-year">${Catalog.escapeHtml(item.date)} · ${Catalog.escapeHtml(subtitle)}</span>
                        <span class="btn-card-red">Ver olhar da Curadoria</span>
                    </span>
                </button>
            </article>`;
    }

    function featuredCardMarkup(item, index) {
        const key = register("highlight", item.id, item);
        return `
            <article class="curadoria-feature-card light-burst-card galaxy-glow ${index === 0 ? "lead" : ""}">
                <span class="card-light-burst" aria-hidden="true"></span>
                <button type="button" data-curated-key="${Catalog.escapeHtml(key)}" aria-label="Ver detalhes de ${Catalog.escapeHtml(item.title)}">
                    <span class="featured-card-poster">
                        <span class="poster-fallback" aria-hidden="true">${Catalog.escapeHtml(item.title.slice(0, 1))}</span>
                        <span class="curated-poster-slot" data-poster-for="${Catalog.escapeHtml(item.id)}"></span>
                        <span class="featured-card-shade"></span>
                    </span>
                    <span class="featured-card-content">
                        <span class="featured-rank">0${index + 1}</span>
                        <span class="featured-priority">${Catalog.escapeHtml(item.priority)}</span>
                        <strong>${Catalog.escapeHtml(item.title)}</strong>
                        <span>${Catalog.escapeHtml(item.platform)} · ${Catalog.escapeHtml(item.date)}</span>
                    </span>
                </button>
            </article>`;
    }

    function renderHighlights() {
        elements.featuredGrid.innerHTML = data.highlights.slice(0, 5).map(featuredCardMarkup).join("");
        elements.moreHighlightsGrid.innerHTML = data.highlights.slice(5).map(item => compactCardMarkup(item, "highlight")).join("");
    }

    function sportsForFilter() {
        if (sportsFilter === "week") {
            const range = data.featuredWeek || { start: 1, end: 7 };
            return data.sports.filter(event => event.day >= range.start && event.day <= range.end);
        }
        if (sportsFilter === "all") return data.sports;
        return data.sports.filter(event => event.category === sportsFilter);
    }

    function sportsCardMarkup(event, index) {
        const id = `${event.day}-${event.competition}-${event.title}`;
        const key = register("sport", id, event);
        return `
            <article class="sports-event-card light-burst-card ${event.featured ? "featured" : ""}">
                <span class="card-light-burst" aria-hidden="true"></span>
                <button type="button" data-curated-key="${Catalog.escapeHtml(key)}" aria-label="Ver detalhes de ${Catalog.escapeHtml(event.title)}">
                    <span class="sports-date-block"><strong>${String(event.day).padStart(2, "0")}</strong><small>${Catalog.escapeHtml(data.monthShort || "MÊS")}</small></span>
                    <span class="sports-event-main">
                        <span class="sports-competition">${Catalog.escapeHtml(event.competition)}</span>
                        <strong>${Catalog.escapeHtml(event.title)}</strong>
                        <span class="sports-channels">${event.channels.map(channel => `<span>${Catalog.escapeHtml(channel)}</span>`).join("")}</span>
                    </span>
                    <span class="sports-time ${event.pending ? "pending" : ""}">${Catalog.escapeHtml(event.time)}</span>
                </button>
            </article>`;
    }

    function renderSports() {
        const events = sportsForFilter();
        elements.sportsAgenda.innerHTML = events.map(sportsCardMarkup).join("");
        elements.sportsResultCount.textContent = `${events.length} evento${events.length === 1 ? "" : "s"}`;

        elements.sportsFilters.querySelectorAll("[data-sports-filter]").forEach(button => {
            const active = button.dataset.sportsFilter === sportsFilter;
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
        });
    }

    function renderSportsFeature() {
        const range = data.featuredWeek || { start: 1, end: 31 };
        const event = data.sports.find(item => item.featured && item.day >= range.start && item.day <= range.end)
            || data.sports.find(item => item.day >= range.start && item.day <= range.end)
            || data.sports[0];
        if (!event) {
            elements.sportsFeature.hidden = true;
            return;
        }
        const key = register("sport", "sports-feature", event);
        elements.sportsFeature.innerHTML = `
            <article class="sports-feature-card light-burst-card">
                <span class="card-light-burst" aria-hidden="true"></span>
                <button type="button" data-curated-key="${Catalog.escapeHtml(key)}" aria-label="Abrir destaque esportivo ${Catalog.escapeHtml(event.title)}">
                    <span class="sports-feature-label">Destaque da semana</span>
                    <span class="sports-feature-date"><strong>${String(event.day).padStart(2, "0")}</strong><small>${Catalog.escapeHtml(data.monthShort || "MÊS")} · ${Catalog.escapeHtml(event.time)}</small></span>
                    <span class="sports-feature-copy">
                        <small>${Catalog.escapeHtml(event.competition)}</small>
                        <strong>${Catalog.escapeHtml(event.title)}</strong>
                        <span>${event.channels.map(channel => Catalog.escapeHtml(channel)).join(" · ")}</span>
                    </span>
                    <span class="sports-feature-action">Ver transmissão <span aria-hidden="true">→</span></span>
                </button>
            </article>`;
    }

    function liveCardMarkup(item, index) {
        const id = `live-${index}`;
        const key = register("live", id, item);
        return `
            <article class="live-card light-burst-card">
                <span class="card-light-burst" aria-hidden="true"></span>
                <button type="button" data-curated-key="${Catalog.escapeHtml(key)}" aria-label="Ver detalhes de ${Catalog.escapeHtml(item.title)}">
                    <span class="live-date"><strong>${Catalog.escapeHtml(item.date.slice(0, 2))}</strong><small>${Catalog.escapeHtml(data.monthShort || "MÊS")}</small></span>
                    <span class="live-card-copy">
                        <span class="live-kind"><i aria-hidden="true"></i>${Catalog.escapeHtml(item.kind)}</span>
                        <strong>${Catalog.escapeHtml(item.title)}</strong>
                        <span>${Catalog.escapeHtml(item.platform)}</span>
                    </span>
                    <span class="live-time">${Catalog.escapeHtml(item.time)}</span>
                </button>
            </article>`;
    }

    function renderLive() {
        elements.liveGrid.innerHTML = data.live.map(liveCardMarkup).join("");
    }

    function renderEditorial() {
        elements.editorialGrid.innerHTML = data.editorial.map(item => compactCardMarkup(item, "editorial")).join("");
    }

    function normalize(value) {
        return String(value || "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-zA-Z0-9 ]/g, " ")
            .replace(/\b(temporada|season|t)\s*\d+\b/gi, " ")
            .replace(/\s+/g, " ")
            .trim()
            .toLowerCase();
    }

    function bestSearchResult(item, results) {
        const expected = normalize(item.searchTitle || item.title);
        const best = (results || [])
            .filter(result => result.media_type === "movie" || result.media_type === "tv")
            .map(result => {
                const candidate = normalize(result.title || result.name);
                let score = candidate === expected ? 100 : 0;
                if (candidate.includes(expected) || expected.includes(candidate)) score += 45;
                const expectedWords = new Set(expected.split(" "));
                score += candidate.split(" ").filter(word => expectedWords.has(word)).length * 5;
                return { result, score };
            })
            .sort((a, b) => b.score - a.score)[0];
        return best?.score >= 10 ? best.result : null;
    }

    function applyPoster(item, match) {
        if (!match?.poster_path) return;
        document.querySelectorAll(`[data-poster-for="${item.id}"]`).forEach(slot => {
            if (slot.querySelector("img")) return;
            slot.innerHTML = `<img class="${slot.closest(".featured-card-poster") ? "featured-poster-img" : "card-poster"}" src="https://image.tmdb.org/t/p/w500${Catalog.escapeHtml(match.poster_path)}" alt="Pôster de ${Catalog.escapeHtml(item.title)}" loading="lazy" data-image-fallback>`;
        });
    }

    async function enrichPosters() {
        const titles = [...data.highlights, ...data.editorial];
        await Catalog.mapWithConcurrency(titles, 4, async item => {
            try {
                const response = await Catalog.api("/search/multi", { query: item.searchTitle || item.title, include_adult: false });
                const match = bestSearchResult(item, response.results);
                if (match) {
                    tmdbMatches.set(item.id, match);
                    applyPoster(item, match);
                }
            } catch (_) {
                // A página permanece completa com os dados editoriais e o fallback visual.
            }
        });
    }

    function detailForKey(key) {
        const separator = key.indexOf(":");
        const kind = key.slice(0, separator);
        const id = key.slice(separator + 1);
        return { kind, item: itemIndex.get(key), id };
    }

    function triggerCardBurst(card, callback) {
        const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
        if (!card || card.classList.contains("card-opening")) return;
        card.classList.add("card-opening");
        card.classList.remove("light-burst-active");
        void card.offsetWidth;
        card.classList.add("light-burst-active");
        window.setTimeout(() => callback(), reducedMotion ? 0 : 340);
        window.setTimeout(() => card.classList.remove("light-burst-active", "card-opening"), reducedMotion ? 0 : 760);
    }

    function triggerDialogBurst() {
        elements.dialog.classList.remove("details-light-burst");
        void elements.dialog.offsetWidth;
        elements.dialog.classList.add("details-light-burst");
        window.setTimeout(() => elements.dialog.classList.remove("details-light-burst"), 1000);
    }

    function posterForDetail(item, match) {
        const path = match?.poster_path;
        return `
            <div class="modal-poster-wrap curated-modal-poster">
                <span class="poster-fallback" aria-hidden="true">${Catalog.escapeHtml(item.title.slice(0, 1).toUpperCase())}</span>
                ${path ? `<img class="modal-poster-img" src="https://image.tmdb.org/t/p/w500${Catalog.escapeHtml(path)}" alt="Pôster de ${Catalog.escapeHtml(item.title)}" data-image-fallback>` : ""}
            </div>`;
    }

    function openTitleDetail(kind, item) {
        const match = tmdbMatches.get(item.id);
        const synopsis = item.synopsis || match?.overview || "A planilha posiciona este conteúdo entre as prioridades editoriais de agosto. A sinopse ainda não foi fornecida pela Curadoria.";
        const editorialText = item.editorial || `${item.priority} na seleção de agosto da Curadoria.`;
        const meta = [item.format || item.genre, item.date, item.platform].filter(Boolean);
        elements.dialog.querySelector(".dialog-content").style.setProperty("--modal-backdrop", match?.backdrop_path ? `url("https://image.tmdb.org/t/p/w1280${match.backdrop_path}")` : "none");
        elements.dialog.querySelector(".dialog-content").innerHTML = `
            <button class="modal-close-btn" type="button" data-action="close-dialog" aria-label="Fechar detalhes">×</button>
            <div class="modal-content-grid curated-modal-grid">
                <div class="modal-poster-side">${posterForDetail(item, match)}</div>
                <div class="modal-info-side">
                    <span class="curated-modal-kicker">✦ Selecionado pela Curadoria</span>
                    <h2 id="detailsTitle" class="modal-title">${Catalog.escapeHtml(item.title)}</h2>
                    <div class="modal-meta">${meta.map(value => `<span>${Catalog.escapeHtml(value)}</span>`).join("")}</div>
                    <div class="curated-source-panel">
                        <span><small>Onde assistir</small><strong>${Catalog.escapeHtml(item.platform)}</strong></span>
                        <span><small>Quando</small><strong>${Catalog.escapeHtml(item.date)}</strong></span>
                        ${item.imdb ? `<span><small>Nota informada</small><strong>${Catalog.escapeHtml(item.imdb)} IMDb</strong></span>` : ""}
                    </div>
                    <section class="curated-editorial-note">
                        <span>Olhar da Curadoria</span>
                        <p>${Catalog.escapeHtml(editorialText)}</p>
                    </section>
                    <section class="detail-section">
                        <h3>Sinopse</h3>
                        <p class="modal-synopsis">${Catalog.escapeHtml(synopsis)}</p>
                    </section>
                    ${match?.vote_average ? `<p class="curated-tmdb-note">Informação complementar: nota ${Number(match.vote_average).toFixed(1)} no TMDB.</p>` : ""}
                </div>
            </div>`;
        if (!elements.dialog.open) elements.dialog.showModal();
        document.body.classList.add("modal-open");
        triggerDialogBurst();
    }

    function openEventDetail(kind, item) {
        const isSport = kind === "sport";
        const date = isSport ? `${String(item.day).padStart(2, "0")}/${String(data.monthNumber || "").padStart(2, "0")}` : item.date;
        const platform = isSport ? item.channels.join(" · ") : item.platform;
        const title = item.title;
        elements.dialog.querySelector(".dialog-content").style.setProperty("--modal-backdrop", "none");
        elements.dialog.querySelector(".dialog-content").innerHTML = `
            <button class="modal-close-btn" type="button" data-action="close-dialog" aria-label="Fechar detalhes">×</button>
            <div class="event-modal">
                <span class="event-modal-icon" aria-hidden="true">${isSport ? "◉" : "●"}</span>
                <span class="curated-modal-kicker">${isSport ? "Agenda esportiva" : "Evento ao vivo"} · Curadoria</span>
                <h2 id="detailsTitle">${Catalog.escapeHtml(title)}</h2>
                <p class="event-modal-competition">${Catalog.escapeHtml(isSport ? item.competition : item.kind)}</p>
                <div class="event-modal-facts">
                    <span><small>Data</small><strong>${Catalog.escapeHtml(date)}</strong></span>
                    <span><small>Horário</small><strong>${Catalog.escapeHtml(item.time)}</strong></span>
                </div>
                <section class="event-watch-panel">
                    <small>Onde acompanhar</small>
                    <strong>${Catalog.escapeHtml(platform)}</strong>
                </section>
                ${item.pending ? `<p class="event-pending-note">A Curadoria ainda não recebeu todos os detalhes deste evento. O que falta está sinalizado como “a confirmar”.</p>` : ""}
                <p class="event-modal-source">Fonte: arquivo mensal da área de Curadoria · ${Catalog.escapeHtml(data.edition)}.</p>
            </div>`;
        if (!elements.dialog.open) elements.dialog.showModal();
        document.body.classList.add("modal-open");
        triggerDialogBurst();
    }

    document.addEventListener("click", event => {
        const guideAccess = event.target.closest("[data-guide-access]");
        if (guideAccess) {
            event.preventDefault();
            triggerCardBurst(guideAccess.closest(".guide-access-card"), () => {
                window.location.href = guideAccess.href;
            });
            return;
        }

        const filter = event.target.closest("[data-sports-filter]");
        if (filter) {
            sportsFilter = filter.dataset.sportsFilter;
            renderSports();
            return;
        }

        const opener = event.target.closest("[data-curated-key]");
        if (!opener) return;
        const detail = detailForKey(opener.dataset.curatedKey);
        if (!detail.item) return;
        const card = opener.closest(".movie-card, .light-burst-card");
        triggerCardBurst(card, () => {
            if (detail.kind === "sport" || detail.kind === "live") openEventDetail(detail.kind, detail.item);
            else openTitleDetail(detail.kind, detail.item);
        });
    });

    renderEditionCopy();
    renderHighlights();
    renderSportsFeature();
    renderSports();
    renderLive();
    renderEditorial();
    const guideTotal = window.CURADORIA_GUIDE_DATA?.items?.length;
    const guideAccessCount = document.getElementById("guideAccessCount");
    if (guideTotal && guideAccessCount) guideAccessCount.textContent = `${guideTotal.toLocaleString("pt-BR")} conteúdos`;
    enrichPosters();
})();
