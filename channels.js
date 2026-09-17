(function () {
    "use strict";

    const Catalog = window.CineCatalog;
    const state = {
        channelKey: "Paramount+",
        movie: { page: 0, totalPages: 1, items: [], loading: false, controller: null },
        tv: { page: 0, totalPages: 1, items: [], loading: false, controller: null },
    };

    const elements = {
        channelGrid: document.getElementById("channelsGrid"),
        channelStatus: document.getElementById("channelStatus"),
        moviesTitle: document.getElementById("channelMoviesTitle"),
        seriesTitle: document.getElementById("channelSeriesTitle"),
        moviesGrid: document.getElementById("moviesGrid"),
        seriesGrid: document.getElementById("seriesGrid"),
        moviesMore: document.getElementById("moviesMore"),
        seriesMore: document.getElementById("seriesMore"),
    };

    function activeChannel() {
        return Catalog.CHANNELS[state.channelKey];
    }

    function isThematic(channel = activeChannel()) {
        return !channel.providerIds.length && Boolean(channel.themeGenre);
    }

    function renderChannels() {
        elements.channelGrid.innerHTML = Object.entries(Catalog.CHANNELS).map(([key, channel]) => `
            <button class="channel-card-btn galaxy-glow ${state.channelKey === key ? "active" : ""}" type="button" data-channel="${Catalog.escapeHtml(key)}" aria-pressed="${state.channelKey === key}" title="Selecionar ${Catalog.escapeHtml(key)}">
                <img src="${Catalog.escapeHtml(channel.logo)}" alt="${Catalog.escapeHtml(key)}" class="channel-logo-img" data-image-fallback>
                <span class="provider-name-fallback">${Catalog.escapeHtml(key)}</span>
                ${!channel.providerIds.length ? `<span class="channel-mode-badge">${channel.unavailable ? "Grade externa" : "Seleção temática"}</span>` : ""}
            </button>`).join("");
    }

    function renderChannelContext() {
        const channel = activeChannel();
        if (channel.unavailable) {
            elements.channelStatus.innerHTML = `<strong>${Catalog.escapeHtml(state.channelKey)}</strong><span>A programação deste canal não pode ser confirmada pela fonte atual. Consulte a grade oficial.</span>`;
            elements.channelStatus.className = "channel-status warning";
            setSectionTitle(elements.moviesTitle, "Programação do canal");
            setSectionTitle(elements.seriesTitle, "Informações adicionais");
        } else if (isThematic(channel)) {
            elements.channelStatus.innerHTML = `<strong>${Catalog.escapeHtml(state.channelKey)}</strong><span>Seleção temática: os títulos combinam com o perfil do canal, sem indicar disponibilidade confirmada.</span>`;
            elements.channelStatus.className = "channel-status thematic";
            setSectionTitle(elements.moviesTitle, "Filmes relacionados ao perfil do canal");
            setSectionTitle(elements.seriesTitle, "Séries e programas relacionados");
        } else {
            elements.channelStatus.innerHTML = `<strong>${Catalog.escapeHtml(state.channelKey)}</strong><span>Resultados do catálogo brasileiro por assinatura. A disponibilidade é confirmada novamente ao abrir cada título.</span>`;
            elements.channelStatus.className = "channel-status verified";
            setSectionTitle(elements.moviesTitle, "Filmes disponíveis");
            setSectionTitle(elements.seriesTitle, "Séries e programas disponíveis");
        }
    }

    function setSectionTitle(element, text) {
        element.innerHTML = `<span class="title-red-bar" aria-hidden="true"></span>${Catalog.escapeHtml(text)}`;
    }

    function channelParams(type, page) {
        const channel = activeChannel();
        const params = { page, sort_by: "popularity.desc" };
        if (channel.providerIds.length) {
            params.watch_region = Catalog.REGION;
            params.with_watch_providers = channel.providerIds.join("|");
            params.with_watch_monetization_types = "flatrate";
            if (channel.themeGenre) params.with_genres = channel.themeGenre;
        } else if (channel.themeGenre) {
            params.with_genres = channel.themeGenre;
        }
        return params;
    }

    async function loadType(type, append = false) {
        const channel = activeChannel();
        const listing = state[type];
        if (append && listing.loading) return;
        if (!append) {
            listing.controller?.abort();
            listing.loading = false;
        }
        const controller = new AbortController();
        listing.controller = controller;
        const requestedChannel = state.channelKey;
        const grid = type === "movie" ? elements.moviesGrid : elements.seriesGrid;
        const moreButton = type === "movie" ? elements.moviesMore : elements.seriesMore;
        const retryAction = type === "movie" ? "retry-channel-movies" : "retry-channel-series";

        if (channel.unavailable) {
            listing.items = [];
            listing.page = 1;
            listing.totalPages = 1;
            grid.innerHTML = Catalog.stateMarkup(
                type === "movie" ? "Catálogo automático indisponível" : "Consulte a programação oficial",
                type === "movie" ? "Para evitar informações incorretas, não exibimos títulos por aproximação." : "Este canal possui programação própria, que não é representada de forma confiável pela fonte atual."
            );
            moreButton.hidden = true;
            return;
        }

        listing.loading = true;
        const page = append ? listing.page + 1 : 1;
        if (!append) {
            listing.items = [];
            grid.innerHTML = Catalog.skeletonMarkup(10);
        }
        moreButton.disabled = true;
        moreButton.textContent = append ? "Carregando…" : "Carregar mais";

        try {
            const data = await Catalog.api(`/discover/${type}`, channelParams(type, page), { signal: controller.signal });
            if (listing.controller !== controller || state.channelKey !== requestedChannel) return;
            const items = data.results || [];
            listing.page = Number(data.page || page);
            listing.totalPages = Math.min(Number(data.total_pages || 1), 500);
            listing.items = append ? [...listing.items, ...items] : items;

            if (!listing.items.length) {
                grid.innerHTML = Catalog.stateMarkup(
                    "Nenhum conteúdo confirmado",
                    isThematic(channel) ? "Não encontramos uma seleção temática para esta categoria." : "O catálogo pode estar sendo atualizado. Tente novamente mais tarde."
                );
            } else {
                const markup = items.map(item => Catalog.cardMarkup(item, type, isThematic(channel) ? {
                    availability: "Seleção temática",
                    availabilityClass: "thematic",
                } : {})).join("");
                if (append) grid.insertAdjacentHTML("beforeend", markup);
                else grid.innerHTML = markup;
            }
            moreButton.hidden = listing.page >= listing.totalPages || !listing.items.length;
        } catch (error) {
            if (error.name === "AbortError") return;
            if (!append) grid.innerHTML = Catalog.stateMarkup("Não foi possível carregar esta seção", "Verifique sua conexão e tente novamente.", { kind: "error", retryAction });
            moreButton.hidden = !append;
        } finally {
            if (listing.controller !== controller || state.channelKey !== requestedChannel) return;
            listing.loading = false;
            moreButton.disabled = false;
            moreButton.textContent = "Carregar mais";
        }
    }

    function loadChannel() {
        state.movie.controller?.abort();
        state.tv.controller?.abort();
        renderChannels();
        renderChannelContext();
        state.movie = { page: 0, totalPages: 1, items: [], loading: false, controller: null };
        state.tv = { page: 0, totalPages: 1, items: [], loading: false, controller: null };
        loadType("movie");
        loadType("tv");
    }

    elements.channelGrid.addEventListener("click", event => {
        const button = event.target.closest("[data-channel]");
        if (!button || button.dataset.channel === state.channelKey) return;
        state.channelKey = button.dataset.channel;
        loadChannel();
        const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
        elements.channelStatus.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
    });
    elements.moviesMore.addEventListener("click", () => loadType("movie", true));
    elements.seriesMore.addEventListener("click", () => loadType("tv", true));
    document.addEventListener("click", event => {
        const action = event.target.closest("[data-action]")?.dataset.action;
        if (action === "retry-channel-movies") loadType("movie");
        if (action === "retry-channel-series") loadType("tv");
    });

    window.getCatalogContext = () => ({
        channelKey: state.channelKey,
        thematic: isThematic(),
    });

    loadChannel();
})();
