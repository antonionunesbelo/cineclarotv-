(function () {
    "use strict";

    const config = window.CINECLARO_CONFIG || {};
    const BASE = "https://api.themoviedb.org/3";
    const IMG = "https://image.tmdb.org/t/p/";
    const REGION = config.region || "BR";
    const LANGUAGE = config.language || "pt-BR";
    const CACHE_TTL = Math.max(1, Number(config.cacheMinutes) || 15) * 60 * 1000;
    const REQUEST_TIMEOUT = Math.max(3000, Number(config.requestTimeoutMs) || 12000);

    const PROVIDERS = Object.freeze({
        "Netflix": { id: 8, logo: "https://mondrian.claro.com.br/channels/default/netflix.svg" },
        "HBO Max": { id: 1899, logo: "https://mondrian.claro.com.br/channels/inverse/hbo-max.svg" },
        "Disney+": { id: 337, logo: "https://mondrian.claro.com.br/channels/inverse/disney-plus.svg" },
        "Prime Video": { id: 119, logo: "https://mondrian.claro.com.br/channels/default/prime-video.svg" },
        "Apple TV": { id: 350, logo: "https://mondrian.claro.com.br/channels/inverse/apple-tv.svg" },
        "Globoplay": { id: 307, logo: "https://mondrian.claro.com.br/channels/default/globoplay.svg" },
    });

    const CHANNELS = Object.freeze({
        "Paramount+": { providerIds: [531, 582, 2303], logo: "https://mondrian.claro.com.br/channels/default/paramountplus.svg" },
        "Premiere": { providerIds: [], logo: "https://mondrian.claro.com.br/channels/default/premiere.svg", unavailable: true },
        "Crunchyroll": { providerIds: [283, 1968], logo: "https://mondrian.claro.com.br/channels/default/crunchyroll.svg" },
        "Universal+": { providerIds: [1889], logo: "https://mondrian.claro.com.br/channels/inverse/universalplus.svg" },
        "Telecine": { providerIds: [2156], logo: "https://mondrian.claro.com.br/channels/inverse/telecine.svg" },
        "Cindie": { providerIds: [], logo: "https://mondrian.claro.com.br/channels/inverse/cindie.svg", themeGenre: 18 },
        "Mezzo": { providerIds: [], logo: "https://mondrian.claro.com.br/channels/inverse/mezzo-live-hd.svg", themeGenre: 10402 },
        "Stingray": { providerIds: [2158], logo: "https://mondrian.claro.com.br/channels/inverse/stingray-karaoke.svg" },
        "Adrenalina Pura+": { providerIds: [2106, 2107], logo: "https://mondrian.claro.com.br/channels/inverse/adrenalina-puraplus.svg" },
        "Looke": { providerIds: [47, 683], logo: "https://mondrian.claro.com.br/channels/default/looke.svg" },
        "Looke Kids": { providerIds: [47], logo: "https://mondrian.claro.com.br/channels/default/looke-kids.svg", themeGenre: 16 },
        "Edye": { providerIds: [], logo: "https://mondrian.claro.com.br/channels/inverse/edye.svg", themeGenre: 16 },
        "Lumine": { providerIds: [], logo: "https://mondrian.claro.com.br/channels/inverse/lumine.svg", themeGenre: 36 },
        "Aquarius": { providerIds: [2608], logo: "https://mondrian.claro.com.br/channels/inverse/aquarius.svg" },
        "Darkflix": { providerIds: [], logo: "https://mondrian.claro.com.br/channels/inverse/darkflix.svg", themeGenre: 27 },
    });

    const GENRES = Object.freeze([
        { name: "Ação", movie: 28, tv: 10759 },
        { name: "Animação & Kids", movie: 16, tv: 16 },
        { name: "Comédia", movie: 35, tv: 35 },
        { name: "Documentário", movie: 99, tv: 99 },
        { name: "Drama", movie: 18, tv: 18 },
        { name: "Romance", movie: 10749, tv: null },
        { name: "Suspense", movie: 9648, tv: 9648 },
        { name: "Terror", movie: 27, tv: null },
    ]);

    const responseCache = new Map();
    const itemCache = new Map();
    let modalController = null;

    function escapeHtml(value) {
        return String(value ?? "")
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#039;");
    }

    function providerIds(provider) {
        if (!provider) return [];
        return [provider.id, ...(provider.altIds || [])];
    }

    function providerQuery(provider) {
        return providerIds(provider).join("|");
    }

    function allProviderIds() {
        return Object.values(PROVIDERS).flatMap(providerIds);
    }

    function providerKeyFromId(id) {
        return Object.keys(PROVIDERS).find(key => providerIds(PROVIDERS[key]).includes(Number(id))) || null;
    }

    function buildUrl(path, params) {
        if (config.tmdbProxy) {
            const proxyUrl = new URL(config.tmdbProxy, window.location.href);
            proxyUrl.searchParams.set("path", path);
            Object.entries(params).forEach(([key, value]) => {
                if (value !== undefined && value !== null && value !== "") proxyUrl.searchParams.set(key, String(value));
            });
            return proxyUrl;
        }

        const url = new URL(`${BASE}${path}`);
        if (!config.tmdbApiKey) throw new Error("Configuração da API ausente.");
        url.searchParams.set("api_key", config.tmdbApiKey);
        Object.entries(params).forEach(([key, value]) => {
            if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
        });
        return url;
    }

    function wait(ms, signal) {
        return new Promise((resolve, reject) => {
            const timer = window.setTimeout(resolve, ms);
            signal?.addEventListener("abort", () => {
                clearTimeout(timer);
                reject(new DOMException("Operação cancelada", "AbortError"));
            }, { once: true });
        });
    }

    async function api(path, params = {}, options = {}) {
        const completeParams = { language: LANGUAGE, ...params };
        const url = buildUrl(path, completeParams);
        const cacheKey = url.toString();
        const cached = responseCache.get(cacheKey);
        if (!options.noCache && cached && Date.now() - cached.createdAt < CACHE_TTL) return cached.value;

        let lastError;
        for (let attempt = 0; attempt < 2; attempt += 1) {
            const controller = new AbortController();
            const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
            const abortFromParent = () => controller.abort();
            options.signal?.addEventListener("abort", abortFromParent, { once: true });

            try {
                const response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
                if (!response.ok) {
                    const retryable = response.status === 429 || response.status >= 500;
                    if (retryable && attempt === 0) {
                        await wait(500, options.signal);
                        continue;
                    }
                    throw new Error(`Falha ao consultar o catálogo (${response.status}).`);
                }
                const data = await response.json();
                if (!options.noCache) responseCache.set(cacheKey, { value: data, createdAt: Date.now() });
                return data;
            } catch (error) {
                lastError = error;
                if (options.signal?.aborted) throw new DOMException("Operação cancelada", "AbortError");
                if (error.name === "AbortError" && attempt === 0) continue;
                if (attempt === 0 && error instanceof TypeError) {
                    await wait(400, options.signal);
                    continue;
                }
                throw error;
            } finally {
                clearTimeout(timeout);
                options.signal?.removeEventListener("abort", abortFromParent);
            }
        }
        throw lastError || new Error("Não foi possível consultar o catálogo.");
    }

    function cacheItem(item, type) {
        if (item?.id) itemCache.set(`${type}_${item.id}`, item);
    }

    function imageUrl(path, size = "w500") {
        return path ? `${IMG}${size}${path}` : "";
    }

    function providerLogoMarkup(key, className = "provider-mini-logo") {
        const provider = PROVIDERS[key];
        if (!provider) return "";
        return `<img class="${className}" src="${escapeHtml(provider.logo)}" alt="${escapeHtml(key)}" data-image-fallback>`;
    }

    function cardMarkup(item, type, options = {}) {
        cacheItem(item, type);
        const title = item.title || item.name || "Título não informado";
        const poster = imageUrl(item.poster_path);
        const year = String(item.release_date || item.first_air_date || "").slice(0, 4);
        const providerKeys = options.providerKeys || [];
        const availability = options.availability || "";
        const providerMarkup = providerKeys.length
            ? `<div class="card-providers" aria-label="Disponível em ${escapeHtml(providerKeys.join(", "))}">${providerKeys.map(key => providerLogoMarkup(key)).join("")}</div>`
            : availability ? `<div class="card-availability ${options.availabilityClass || ""}">${escapeHtml(availability)}</div>` : "";

        return `
            <article class="movie-card galaxy-glow">
                <span class="card-light-burst" aria-hidden="true"></span>
                <button class="card-open-button" type="button" data-action="open-details" data-type="${type}" data-id="${Number(item.id)}" aria-label="Ver detalhes de ${escapeHtml(title)}">
                    <span class="card-poster-wrap">
                        <span class="poster-fallback" aria-hidden="true">${escapeHtml(title.slice(0, 1).toUpperCase())}</span>
                        ${poster ? `<img class="card-poster" src="${escapeHtml(poster)}" alt="Pôster de ${escapeHtml(title)}" loading="lazy" data-image-fallback>` : ""}
                    </span>
                    <span class="card-info">
                        <span class="card-title-text">${escapeHtml(title)}</span>
                        ${year ? `<span class="card-year">${escapeHtml(year)}</span>` : ""}
                        ${providerMarkup}
                        <span class="btn-card-red">Ver detalhes</span>
                    </span>
                </button>
            </article>`;
    }

    function skeletonMarkup(count = 10) {
        return Array.from({ length: count }, () => `
            <div class="skeleton-card" aria-hidden="true">
                <div class="skeleton skeleton-poster"></div>
                <div class="skeleton skeleton-line"></div>
                <div class="skeleton skeleton-button"></div>
            </div>`).join("");
    }

    function stateMarkup(title, message, options = {}) {
        return `
            <div class="empty-state ${options.kind || ""}" role="status">
                <strong>${escapeHtml(title)}</strong>
                <span>${escapeHtml(message)}</span>
                ${options.retryAction ? `<button class="btn-secondary" type="button" data-action="${escapeHtml(options.retryAction)}">Tentar novamente</button>` : ""}
            </div>`;
    }

    function brazilFlatrate(details) {
        return details?.["watch/providers"]?.results?.[REGION]?.flatrate
            || details?.results?.[REGION]?.flatrate
            || [];
    }

    function matchingMainProviderKeys(details) {
        const seen = new Set();
        brazilFlatrate(details).forEach(provider => {
            const key = providerKeyFromId(provider.provider_id);
            if (key) seen.add(key);
        });
        return [...seen];
    }

    async function availabilityForItem(item, signal) {
        const type = item.media_type || (item.title ? "movie" : "tv");
        const data = await api(`/${type}/${item.id}/watch/providers`, {}, { signal });
        return matchingMainProviderKeys(data);
    }

    async function mapWithConcurrency(items, limit, mapper, signal) {
        const results = new Array(items.length);
        let cursor = 0;
        async function worker() {
            while (cursor < items.length) {
                if (signal?.aborted) throw new DOMException("Operação cancelada", "AbortError");
                const index = cursor;
                cursor += 1;
                results[index] = await mapper(items[index], index);
            }
        }
        await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
        return results;
    }

    function getTrailer(details) {
        const videos = details?.videos?.results || [];
        const trailer = videos.find(video => video.site === "YouTube" && video.type === "Trailer" && video.iso_639_1 === "pt")
            || videos.find(video => video.site === "YouTube" && video.type === "Trailer")
            || videos.find(video => video.site === "YouTube");
        return trailer?.key ? `https://www.youtube.com/watch?v=${encodeURIComponent(trailer.key)}` : "";
    }

    function getCertification(details, type) {
        if (type === "movie") {
            const brazil = (details?.release_dates?.results || []).find(entry => entry.iso_3166_1 === REGION);
            return brazil?.release_dates?.find(entry => entry.certification)?.certification || "";
        }
        return (details?.content_ratings?.results || []).find(entry => entry.iso_3166_1 === REGION)?.rating || "";
    }

    function getPeople(details, type) {
        const cast = (details?.credits?.cast || []).slice(0, 3).map(person => person.name).filter(Boolean);
        let creators = [];
        if (type === "movie") {
            creators = (details?.credits?.crew || []).filter(person => person.job === "Director").map(person => person.name).slice(0, 2);
        } else {
            creators = (details?.created_by || []).map(person => person.name).slice(0, 2);
        }
        return { cast, creators };
    }

    function detailProvidersMarkup(details, context) {
        const flatrateIds = brazilFlatrate(details).map(provider => Number(provider.provider_id));
        const checked = new Intl.DateTimeFormat("pt-BR").format(new Date());
        let content = "";

        if (context.channelKey) {
            const channel = CHANNELS[context.channelKey];
            if (context.thematic || !channel?.providerIds?.length) {
                content = `
                    <div class="availability-panel thematic">
                        <span class="availability-title">Seleção temática</span>
                        <img class="modal-provider-logo" src="${escapeHtml(channel?.logo || "")}" alt="${escapeHtml(context.channelKey)}" data-image-fallback>
                        <p>Estes títulos combinam com o perfil do canal, mas não representam disponibilidade confirmada.</p>
                    </div>`;
            } else {
                const verified = channel.providerIds.some(id => flatrateIds.includes(id));
                content = `
                    <div class="availability-panel ${verified ? "verified" : "unverified"}">
                        <span class="availability-title">${verified ? "Disponibilidade confirmada" : "Disponibilidade não confirmada"}</span>
                        <img class="modal-provider-logo" src="${escapeHtml(channel.logo)}" alt="${escapeHtml(context.channelKey)}" data-image-fallback>
                        <p>${verified ? "Encontrado no catálogo brasileiro consultado." : "O título não aparece atualmente entre as opções de assinatura consultadas."}</p>
                    </div>`;
            }
        } else if (context.providerKey) {
            const provider = PROVIDERS[context.providerKey];
            const verified = providerIds(provider).some(id => flatrateIds.includes(id));
            content = `
                <div class="availability-panel ${verified ? "verified" : "unverified"}">
                    <span class="availability-title">${verified ? "Disponibilidade confirmada" : "Disponibilidade não confirmada"}</span>
                    ${providerLogoMarkup(context.providerKey, "modal-provider-logo")}
                    <p>${verified ? "Encontrado no catálogo brasileiro consultado." : "O título pode ter saído do catálogo ou estar disponível em outra modalidade."}</p>
                </div>`;
        } else {
            const keys = matchingMainProviderKeys(details);
            content = keys.length
                ? `<div class="availability-panel verified"><span class="availability-title">Disponível por assinatura</span><div class="modal-provider-list">${keys.map(key => providerLogoMarkup(key, "modal-provider-logo")).join("")}</div></div>`
                : `<div class="availability-panel unverified"><span class="availability-title">Não encontrado nos serviços pesquisados</span><p>A disponibilidade pode mudar ou existir em outros serviços.</p></div>`;
        }

        return `${content}<div class="availability-footnote">Consultado em ${escapeHtml(checked)} · Catálogo sujeito a alterações.</div>`;
    }

    function seasonsMarkup(details) {
        const seasons = (details.seasons || []).filter(season => season.season_number > 0);
        if (!seasons.length) return "";
        return `
            <section class="seasons-wrap" aria-labelledby="seasonsTitle">
                <div class="seasons-header-row">
                    <h3 id="seasonsTitle">${seasons.length} temporada${seasons.length > 1 ? "s" : ""}</h3>
                    <button class="season-control-btn" type="button" data-action="toggle-seasons" aria-expanded="false">Mostrar temporadas</button>
                </div>
                <div class="seasons-list" hidden>
                    ${seasons.map(season => `
                        <div class="season-item">
                            <button class="season-header" type="button" data-action="toggle-season" data-series-id="${Number(details.id)}" data-season="${Number(season.season_number)}" aria-expanded="false">
                                <span><strong>T${Number(season.season_number)}</strong> Temporada ${Number(season.season_number)}</span>
                                <span>${Number(season.episode_count || 0)} episódios <span aria-hidden="true">▾</span></span>
                            </button>
                            <div class="season-episodes" hidden></div>
                        </div>`).join("")}
                </div>
            </section>`;
    }

    function renderModal(details, type, context = {}) {
        const dialog = document.getElementById("detailsDialog");
        const dialogContent = document.querySelector("#detailsDialog .dialog-content");
        const title = details.title || details.name || "Título não informado";
        const year = String(details.release_date || details.first_air_date || "").slice(0, 4);
        const rating = details.vote_average ? Number(details.vote_average).toFixed(1) : "Sem nota";
        const runtime = type === "movie"
            ? details.runtime ? `${details.runtime} min` : ""
            : details.episode_run_time?.[0] ? `${details.episode_run_time[0]} min por episódio` : "";
        const certification = getCertification(details, type);
        const genres = (details.genres || []).map(genre => `<span class="modal-genre-tag">${escapeHtml(genre.name)}</span>`).join("");
        const overview = details.overview || "Sinopse não disponível para este título.";
        const poster = imageUrl(details.poster_path);
        const backdrop = imageUrl(details.backdrop_path, "w1280");
        const trailer = getTrailer(details);
        const people = getPeople(details, type);

        dialogContent.style.setProperty("--modal-backdrop", backdrop ? `url("${backdrop}")` : "none");
        dialogContent.innerHTML = `
            <button class="modal-close-btn" type="button" data-action="close-dialog" aria-label="Fechar detalhes">×</button>
            <div class="modal-content-grid">
                <div class="modal-poster-side">
                    <div class="modal-poster-wrap">
                        <span class="poster-fallback" aria-hidden="true">${escapeHtml(title.slice(0, 1).toUpperCase())}</span>
                        ${poster ? `<img class="modal-poster-img" src="${escapeHtml(poster)}" alt="Pôster de ${escapeHtml(title)}" data-image-fallback>` : ""}
                    </div>
                </div>
                <div class="modal-info-side">
                    <h2 id="detailsTitle" class="modal-title">${escapeHtml(title)}</h2>
                    <div class="modal-meta">
                        ${year ? `<span>${escapeHtml(year)}</span>` : ""}
                        <span><strong>Nota TMDB:</strong> ${escapeHtml(rating)}</span>
                        ${runtime ? `<span>${escapeHtml(runtime)}</span>` : ""}
                        ${certification ? `<span><strong>Classificação:</strong> ${escapeHtml(certification)}</span>` : ""}
                    </div>
                    ${genres ? `<div class="modal-genres">${genres}</div>` : ""}
                    ${detailProvidersMarkup(details, context)}
                    <section class="detail-section">
                        <h3>Sinopse</h3>
                        <p class="modal-synopsis">${escapeHtml(overview)}</p>
                    </section>
                    ${people.creators.length ? `<p class="people-line"><strong>${type === "movie" ? "Direção" : "Criação"}:</strong> ${escapeHtml(people.creators.join(", "))}</p>` : ""}
                    ${people.cast.length ? `<p class="people-line"><strong>Elenco principal:</strong> ${escapeHtml(people.cast.join(", "))}</p>` : ""}
                    ${trailer ? `<a href="${escapeHtml(trailer)}" target="_blank" rel="noopener" class="btn-trailer">▶ Assistir trailer no YouTube</a>` : `<p class="trailer-unavailable">Trailer não disponível.</p>`}
                    ${type === "tv" ? seasonsMarkup(details) : ""}
                </div>
            </div>`;
        triggerDialogLightBurst(dialog);
    }

    function triggerDialogLightBurst(dialog) {
        if (!dialog) return;
        dialog.classList.remove("details-light-burst");
        void dialog.offsetWidth;
        dialog.classList.add("details-light-burst");
        window.setTimeout(() => dialog.classList.remove("details-light-burst"), 1000);
    }

    async function openDetails(type, id, context = {}) {
        const dialog = document.getElementById("detailsDialog");
        const dialogContent = dialog?.querySelector(".dialog-content");
        if (!dialog || !dialogContent) return;

        modalController?.abort();
        modalController = new AbortController();
        dialogContent.style.setProperty("--modal-backdrop", "none");
        dialogContent.innerHTML = `<button class="modal-close-btn" type="button" data-action="close-dialog" aria-label="Fechar detalhes">×</button><div class="modal-loading" role="status"><span class="loading-spinner"></span>Carregando detalhes…</div>`;
        if (!dialog.open) dialog.showModal();
        document.body.classList.add("modal-open");

        try {
            const details = await api(`/${type}/${id}`, {
                append_to_response: "videos,watch/providers,credits,content_ratings,release_dates",
            }, { signal: modalController.signal });
            renderModal(details, type, context);
        } catch (error) {
            if (error.name === "AbortError") return;
            const preview = itemCache.get(`${type}_${id}`);
            dialogContent.innerHTML = `
                <button class="modal-close-btn" type="button" data-action="close-dialog" aria-label="Fechar detalhes">×</button>
                <div class="modal-error" role="alert">
                    <strong>${escapeHtml(preview?.title || preview?.name || "Não foi possível abrir este título")}</strong>
                    <span>Verifique sua conexão e tente novamente.</span>
                    <button class="btn-primary" type="button" data-action="retry-details" data-type="${escapeHtml(type)}" data-id="${Number(id)}">Tentar novamente</button>
                </div>`;
            dialogContent.dataset.context = JSON.stringify(context);
        }
    }

    async function loadSeason(button) {
        const container = button.closest(".season-item")?.querySelector(".season-episodes");
        if (!container) return;
        const expanded = button.getAttribute("aria-expanded") === "true";
        button.setAttribute("aria-expanded", String(!expanded));
        container.hidden = expanded;
        if (expanded || container.dataset.loaded) return;

        container.innerHTML = `<div class="season-loading" role="status">Carregando episódios…</div>`;
        try {
            const data = await api(`/tv/${button.dataset.seriesId}/season/${button.dataset.season}`);
            const episodes = data.episodes || [];
            container.innerHTML = episodes.length
                ? episodes.map(episode => `
                    <div class="episode-row">
                        <span class="episode-number">${String(episode.episode_number).padStart(2, "0")}</span>
                        <span class="episode-name">${escapeHtml(episode.name || `Episódio ${episode.episode_number}`)}</span>
                        ${episode.runtime ? `<span class="episode-runtime">${Number(episode.runtime)} min</span>` : ""}
                    </div>`).join("")
                : stateMarkup("Episódios não encontrados", "Ainda não há detalhes disponíveis para esta temporada.");
            container.dataset.loaded = "true";
        } catch (error) {
            container.innerHTML = stateMarkup("Não foi possível carregar os episódios", "Feche e abra novamente esta temporada.", { kind: "compact" });
        }
    }

    function initializeSharedInteractions() {
        document.addEventListener("error", event => {
            const image = event.target;
            if (!(image instanceof HTMLImageElement) || !image.hasAttribute("data-image-fallback")) return;
            image.classList.add("image-failed");
            image.setAttribute("aria-hidden", "true");
        }, true);

        document.addEventListener("click", event => {
            const actionElement = event.target.closest("[data-action]");
            if (!actionElement) return;
            const action = actionElement.dataset.action;

            if (action === "open-details") {
                const context = typeof window.getCatalogContext === "function" ? window.getCatalogContext() : {};
                const card = actionElement.closest(".movie-card");
                const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
                if (card?.classList.contains("card-opening")) return;
                if (card) {
                    card.classList.add("card-opening");
                    card.classList.remove("light-burst-active");
                    void card.offsetWidth;
                    card.classList.add("light-burst-active");
                    window.setTimeout(() => {
                        card.classList.remove("light-burst-active", "card-opening");
                    }, reducedMotion ? 0 : 760);
                }
                window.setTimeout(() => {
                    openDetails(actionElement.dataset.type, Number(actionElement.dataset.id), context);
                }, reducedMotion ? 0 : 360);
            } else if (action === "close-dialog") {
                document.getElementById("detailsDialog")?.close();
            } else if (action === "retry-details") {
                let context = {};
                try { context = JSON.parse(actionElement.closest(".dialog-content")?.dataset.context || "{}"); } catch (_) {}
                openDetails(actionElement.dataset.type, Number(actionElement.dataset.id), context);
            } else if (action === "toggle-seasons") {
                const list = actionElement.closest(".seasons-wrap")?.querySelector(".seasons-list");
                if (!list) return;
                const expanded = actionElement.getAttribute("aria-expanded") === "true";
                actionElement.setAttribute("aria-expanded", String(!expanded));
                actionElement.textContent = expanded ? "Mostrar temporadas" : "Ocultar temporadas";
                list.hidden = expanded;
            } else if (action === "toggle-season") {
                loadSeason(actionElement);
            }
        });

        const dialog = document.getElementById("detailsDialog");
        dialog?.addEventListener("close", () => {
            modalController?.abort();
            document.body.classList.remove("modal-open");
        });
        dialog?.addEventListener("click", event => {
            if (event.target === dialog) dialog.close();
        });
    }

    function todayIso() {
        return new Date().toISOString().slice(0, 10);
    }

    function daysAgoIso(days) {
        const date = new Date();
        date.setDate(date.getDate() - days);
        return date.toISOString().slice(0, 10);
    }

    initializeSharedInteractions();

    window.CineCatalog = Object.freeze({
        PROVIDERS,
        CHANNELS,
        GENRES,
        REGION,
        api,
        allProviderIds,
        availabilityForItem,
        brazilFlatrate,
        cardMarkup,
        daysAgoIso,
        escapeHtml,
        mapWithConcurrency,
        matchingMainProviderKeys,
        providerIds,
        providerQuery,
        providerLogoMarkup,
        skeletonMarkup,
        stateMarkup,
        todayIso,
    });
})();
