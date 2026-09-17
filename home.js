(function () {
    "use strict";

    const Catalog = window.CineCatalog;
    const state = {
        providerKey: null,
        genreIndex: null,
        year: "",
        last30Days: false,
        query: "",
        searchPage: 0,
        searchItems: [],
        searchController: null,
        searchSequence: 0,
        movie: { page: 0, totalPages: 1, items: [], totalResults: 0, loading: false, controller: null },
        tv: { page: 0, totalPages: 1, items: [], totalResults: 0, loading: false, controller: null },
    };

    const elements = {
        curadoriaEdition: document.getElementById("curadoriaEdition"),
        providerGrid: document.getElementById("streamingGrid"),
        genreMenu: document.getElementById("genreMenu"),
        genreButton: document.getElementById("genreButton"),
        yearMenu: document.getElementById("yearMenu"),
        yearButton: document.getElementById("yearButton"),
        last30Button: document.getElementById("last30Button"),
        clearButton: document.getElementById("clearFiltersButton"),
        activeFilters: document.getElementById("activeFilters"),
        catalogStatus: document.getElementById("catalogStatus"),
        searchForm: document.getElementById("searchForm"),
        searchInput: document.getElementById("searchInput"),
        searchSection: document.getElementById("searchSection"),
        searchGrid: document.getElementById("searchGrid"),
        searchTitle: document.getElementById("searchTitle"),
        searchMore: document.getElementById("searchMore"),
        moviesSection: document.getElementById("moviesSection"),
        moviesGrid: document.getElementById("moviesGrid"),
        moviesMore: document.getElementById("moviesMore"),
        seriesSection: document.getElementById("seriesSection"),
        seriesGrid: document.getElementById("seriesGrid"),
        seriesMore: document.getElementById("seriesMore"),
    };

    function renderCuradoriaEdition() {
        const edition = window.CURADORIA_DATA?.edition;
        if (edition && elements.curadoriaEdition) elements.curadoriaEdition.textContent = edition;
    }

    function renderProviders() {
        elements.providerGrid.innerHTML = Object.entries(Catalog.PROVIDERS).map(([key, provider]) => `
            <button class="streaming-card-btn galaxy-glow ${state.providerKey === key ? "active" : ""}" type="button" data-provider="${Catalog.escapeHtml(key)}" aria-pressed="${state.providerKey === key}" title="Filtrar por ${Catalog.escapeHtml(key)}">
                <img src="${Catalog.escapeHtml(provider.logo)}" alt="${Catalog.escapeHtml(key)}" class="provider-logo-img" data-image-fallback>
                <span class="provider-name-fallback">${Catalog.escapeHtml(key)}</span>
            </button>`).join("") + `
            <a href="mais-conteudos.html" class="streaming-card-btn more-content-btn galaxy-glow" aria-label="Ver mais canais e conteúdos">
                <span>Mais canais <strong>+</strong></span>
            </a>`;
    }

    function renderMenus() {
        elements.genreMenu.innerHTML = `
            <button type="button" role="menuitem" data-genre="">Todos os gêneros</button>
            ${Catalog.GENRES.map((genre, index) => `<button type="button" role="menuitem" data-genre="${index}">${Catalog.escapeHtml(genre.name)}</button>`).join("")}`;

        const currentYear = new Date().getFullYear();
        elements.yearMenu.innerHTML = `
            <button type="button" role="menuitem" data-year="">Todos os anos</button>
            ${Array.from({ length: 7 }, (_, index) => currentYear - index).map(year => `<button type="button" role="menuitem" data-year="${year}">${year}</button>`).join("")}`;
    }

    function closeMenus(exceptId = "") {
        document.querySelectorAll(".filter-menu").forEach(menu => {
            if (menu.id === exceptId) return;
            menu.hidden = true;
            const button = document.querySelector(`[aria-controls="${menu.id}"]`);
            button?.setAttribute("aria-expanded", "false");
        });
    }

    function toggleMenu(button, menu) {
        const willOpen = menu.hidden;
        closeMenus(willOpen ? menu.id : "");
        menu.hidden = !willOpen;
        button.setAttribute("aria-expanded", String(willOpen));
        if (willOpen) menu.querySelector("button")?.focus();
    }

    function renderActiveFilters() {
        const chips = [];
        if (state.providerKey) chips.push({ key: "provider", label: state.providerKey });
        if (state.genreIndex !== null) chips.push({ key: "genre", label: Catalog.GENRES[state.genreIndex].name });
        if (state.year) chips.push({ key: "year", label: `Ano ${state.year}` });
        if (state.last30Days) chips.push({ key: "last30", label: "Últimos 30 dias" });

        elements.activeFilters.innerHTML = chips.length
            ? `<span class="active-filter-label">Filtros ativos:</span>${chips.map(chip => `<button type="button" class="filter-chip" data-remove-filter="${chip.key}" aria-label="Remover filtro ${Catalog.escapeHtml(chip.label)}">${Catalog.escapeHtml(chip.label)} <span aria-hidden="true">×</span></button>`).join("")}`
            : `<span class="no-filters">Exibindo todos os serviços e períodos</span>`;
        elements.clearButton.disabled = chips.length === 0 && !state.query;
        elements.genreButton.querySelector("span").textContent = state.genreIndex === null ? "Gênero" : Catalog.GENRES[state.genreIndex].name;
        elements.yearButton.querySelector("span").textContent = state.year ? `Ano ${state.year}` : "Ano de lançamento";
        elements.last30Button.setAttribute("aria-pressed", String(state.last30Days));
        elements.last30Button.classList.toggle("active", state.last30Days);
    }

    function filterParams(type, page) {
        const genre = state.genreIndex !== null ? Catalog.GENRES[state.genreIndex] : null;
        const genreId = genre ? genre[type === "movie" ? "movie" : "tv"] : null;
        const params = {
            page,
            watch_region: Catalog.REGION,
            with_watch_providers: state.providerKey
                ? Catalog.providerQuery(Catalog.PROVIDERS[state.providerKey])
                : Catalog.allProviderIds().join("|"),
            with_watch_monetization_types: "flatrate",
            sort_by: "popularity.desc",
            with_genres: genreId || undefined,
        };

        const prefix = type === "movie" ? "primary_release_date" : "first_air_date";
        if (state.last30Days) {
            params[`${prefix}.gte`] = Catalog.daysAgoIso(30);
            params[`${prefix}.lte`] = Catalog.todayIso();
        } else if (state.year) {
            const currentYear = String(new Date().getFullYear());
            params[`${prefix}.gte`] = `${state.year}-01-01`;
            params[`${prefix}.lte`] = state.year === currentYear ? Catalog.todayIso() : `${state.year}-12-31`;
        }
        return { params, unsupportedGenre: Boolean(genre && !genreId) };
    }

    function updateDiscoveryStatus() {
        const total = state.movie.totalResults + state.tv.totalResults;
        if (!state.movie.loading && !state.tv.loading) {
            elements.catalogStatus.textContent = total
                ? `${total.toLocaleString("pt-BR")} títulos encontrados com os filtros atuais.`
                : "Nenhum título encontrado com os filtros atuais.";
        }
    }

    async function loadType(type, append = false) {
        const listing = state[type];
        if (append && listing.loading) return;
        if (!append) {
            listing.controller?.abort();
            listing.loading = false;
        }
        const controller = new AbortController();
        listing.controller = controller;
        listing.loading = true;
        const grid = type === "movie" ? elements.moviesGrid : elements.seriesGrid;
        const moreButton = type === "movie" ? elements.moviesMore : elements.seriesMore;
        const retryAction = type === "movie" ? "retry-movies" : "retry-series";
        const page = append ? listing.page + 1 : 1;

        if (!append) {
            listing.items = [];
            grid.innerHTML = Catalog.skeletonMarkup(10);
        }
        moreButton.disabled = true;
        moreButton.textContent = append ? "Carregando…" : "Carregar mais";

        try {
            const { params, unsupportedGenre } = filterParams(type, page);
            if (unsupportedGenre) {
                listing.page = 1;
                listing.totalPages = 1;
                listing.totalResults = 0;
                grid.innerHTML = Catalog.stateMarkup("Este gênero não se aplica a esta categoria", "Escolha outro gênero para continuar.");
                moreButton.hidden = true;
                return;
            }

            const data = await Catalog.api(`/discover/${type}`, params, { signal: controller.signal });
            if (listing.controller !== controller) return;
            const items = data.results || [];
            listing.page = Number(data.page || page);
            listing.totalPages = Math.min(Number(data.total_pages || 1), 500);
            listing.totalResults = Number(data.total_results || 0);
            listing.items = append ? [...listing.items, ...items] : items;

            if (!listing.items.length) {
                grid.innerHTML = Catalog.stateMarkup("Nenhum conteúdo encontrado", "Experimente remover um filtro ou selecionar outro serviço.");
            } else {
                const markup = items.map(item => Catalog.cardMarkup(item, type)).join("");
                if (append) grid.insertAdjacentHTML("beforeend", markup);
                else grid.innerHTML = markup;
            }
            moreButton.hidden = listing.page >= listing.totalPages || !listing.items.length;
        } catch (error) {
            if (error.name === "AbortError") return;
            if (!append) grid.innerHTML = Catalog.stateMarkup("Não foi possível carregar esta seção", "Verifique sua conexão e tente novamente.", { kind: "error", retryAction });
            moreButton.hidden = !append;
        } finally {
            if (listing.controller !== controller) return;
            listing.loading = false;
            moreButton.disabled = false;
            moreButton.textContent = "Carregar mais";
            updateDiscoveryStatus();
        }
    }

    function loadDiscovery() {
        state.searchController?.abort();
        state.movie.controller?.abort();
        state.tv.controller?.abort();
        state.movie.loading = false;
        state.tv.loading = false;
        elements.searchSection.hidden = true;
        elements.moviesSection.hidden = false;
        elements.seriesSection.hidden = false;
        elements.catalogStatus.textContent = "Atualizando o catálogo…";
        state.movie.totalResults = 0;
        state.tv.totalResults = 0;
        loadType("movie");
        loadType("tv");
    }

    function searchItemMatchesLocalFilters(item) {
        const type = item.media_type;
        const genre = state.genreIndex !== null ? Catalog.GENRES[state.genreIndex] : null;
        const genreId = genre ? genre[type === "movie" ? "movie" : "tv"] : null;
        if (genre && (!genreId || !(item.genre_ids || []).includes(genreId))) return false;

        const dateString = item.release_date || item.first_air_date || "";
        if (state.last30Days && (!dateString || dateString < Catalog.daysAgoIso(30) || dateString > Catalog.todayIso())) return false;
        if (state.year && !dateString.startsWith(state.year)) return false;
        return true;
    }

    async function enrichSearchItems(items, signal) {
        return Catalog.mapWithConcurrency(items, 4, async item => {
            try {
                const providerKeys = await Catalog.availabilityForItem(item, signal);
                return { item, providerKeys };
            } catch (error) {
                if (error.name === "AbortError") throw error;
                return { item, providerKeys: [], unavailable: true };
            }
        }, signal);
    }

    async function performSearch({ append = false } = {}) {
        const query = elements.searchInput.value.trim();
        state.query = query;
        renderActiveFilters();
        if (!query) {
            state.searchItems = [];
            state.searchPage = 0;
            loadDiscovery();
            return;
        }

        state.searchController?.abort();
        state.movie.controller?.abort();
        state.tv.controller?.abort();
        state.movie.loading = false;
        state.tv.loading = false;
        const controller = new AbortController();
        state.searchController = controller;
        const sequence = ++state.searchSequence;
        const page = append ? state.searchPage + 1 : 1;

        elements.searchSection.hidden = false;
        elements.moviesSection.hidden = true;
        elements.seriesSection.hidden = true;
        elements.searchTitle.textContent = `Resultados para “${query}”`;
        elements.catalogStatus.textContent = "Pesquisando e verificando disponibilidade…";
        elements.searchMore.disabled = true;
        elements.searchMore.textContent = append ? "Carregando…" : "Carregar mais";
        if (!append) {
            state.searchItems = [];
            elements.searchGrid.innerHTML = Catalog.skeletonMarkup(10);
        }

        try {
            const data = await Catalog.api("/search/multi", { query, page, include_adult: false }, { signal: controller.signal, noCache: true });
            const candidates = (data.results || [])
                .filter(item => item.media_type === "movie" || item.media_type === "tv")
                .filter(searchItemMatchesLocalFilters);
            const enriched = await enrichSearchItems(candidates, controller.signal);
            if (sequence !== state.searchSequence) return;

            const visible = state.providerKey
                ? enriched.filter(result => result.providerKeys.includes(state.providerKey))
                : enriched;
            state.searchPage = page;
            state.searchItems = append ? [...state.searchItems, ...visible] : visible;

            const markup = visible.map(result => Catalog.cardMarkup(result.item, result.item.media_type, {
                providerKeys: result.providerKeys,
                availability: result.providerKeys.length ? "" : result.unavailable ? "Não foi possível confirmar" : "Não encontrado nos serviços pesquisados",
                availabilityClass: result.unavailable ? "pending" : "unavailable",
            })).join("");

            if (append) elements.searchGrid.insertAdjacentHTML("beforeend", markup);
            else if (state.searchItems.length) elements.searchGrid.innerHTML = markup;
            else elements.searchGrid.innerHTML = Catalog.stateMarkup("Nenhum resultado confirmado", "Tente outro termo ou remova algum filtro.");

            const suffix = state.providerKey ? ` em ${state.providerKey}` : " nos serviços pesquisados";
            elements.catalogStatus.textContent = `${state.searchItems.length} resultado${state.searchItems.length === 1 ? "" : "s"} exibido${state.searchItems.length === 1 ? "" : "s"}${suffix}.`;
            elements.searchMore.hidden = page >= Number(data.total_pages || 1);
        } catch (error) {
            if (error.name === "AbortError") return;
            if (!append) elements.searchGrid.innerHTML = Catalog.stateMarkup("Não foi possível concluir a busca", "Verifique sua conexão e tente novamente.", { kind: "error", retryAction: "retry-search" });
            elements.catalogStatus.textContent = "A busca encontrou um problema.";
        } finally {
            if (sequence === state.searchSequence) {
                elements.searchMore.disabled = false;
                elements.searchMore.textContent = "Carregar mais";
            }
        }
    }

    function refreshForFilters() {
        renderProviders();
        renderActiveFilters();
        if (elements.searchInput.value.trim()) performSearch();
        else loadDiscovery();
    }

    function clearAll() {
        state.providerKey = null;
        state.genreIndex = null;
        state.year = "";
        state.last30Days = false;
        state.query = "";
        elements.searchInput.value = "";
        closeMenus();
        refreshForFilters();
        elements.searchInput.focus();
    }

    let searchTimer = null;
    elements.searchInput.addEventListener("input", () => {
        clearTimeout(searchTimer);
        searchTimer = window.setTimeout(() => performSearch(), 500);
    });
    elements.searchForm.addEventListener("submit", event => {
        event.preventDefault();
        clearTimeout(searchTimer);
        performSearch();
    });
    elements.providerGrid.addEventListener("click", event => {
        const button = event.target.closest("[data-provider]");
        if (!button) return;
        state.providerKey = state.providerKey === button.dataset.provider ? null : button.dataset.provider;
        refreshForFilters();
    });
    elements.genreButton.addEventListener("click", () => toggleMenu(elements.genreButton, elements.genreMenu));
    elements.yearButton.addEventListener("click", () => toggleMenu(elements.yearButton, elements.yearMenu));
    elements.genreMenu.addEventListener("click", event => {
        const button = event.target.closest("[data-genre]");
        if (!button) return;
        state.genreIndex = button.dataset.genre === "" ? null : Number(button.dataset.genre);
        closeMenus();
        refreshForFilters();
    });
    elements.yearMenu.addEventListener("click", event => {
        const button = event.target.closest("[data-year]");
        if (!button) return;
        state.year = button.dataset.year;
        state.last30Days = false;
        closeMenus();
        refreshForFilters();
    });
    elements.last30Button.addEventListener("click", () => {
        state.last30Days = !state.last30Days;
        if (state.last30Days) state.year = "";
        refreshForFilters();
    });
    elements.clearButton.addEventListener("click", clearAll);
    elements.activeFilters.addEventListener("click", event => {
        const button = event.target.closest("[data-remove-filter]");
        if (!button) return;
        const filter = button.dataset.removeFilter;
        if (filter === "provider") state.providerKey = null;
        if (filter === "genre") state.genreIndex = null;
        if (filter === "year") state.year = "";
        if (filter === "last30") state.last30Days = false;
        refreshForFilters();
    });
    elements.moviesMore.addEventListener("click", () => loadType("movie", true));
    elements.seriesMore.addEventListener("click", () => loadType("tv", true));
    elements.searchMore.addEventListener("click", () => performSearch({ append: true }));
    document.addEventListener("click", event => {
        if (!event.target.closest(".filter-dropdown")) closeMenus();
        const action = event.target.closest("[data-action]")?.dataset.action;
        if (action === "retry-movies") loadType("movie");
        if (action === "retry-series") loadType("tv");
        if (action === "retry-search") performSearch();
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape") closeMenus();
    });

    window.getCatalogContext = () => state.providerKey ? { providerKey: state.providerKey } : {};

    renderCuradoriaEdition();
    renderMenus();
    renderProviders();
    renderActiveFilters();
    loadDiscovery();
})();
