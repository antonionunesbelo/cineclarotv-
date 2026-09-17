(function (root) {
    "use strict";

    const MONTHS = [
        { number: 1, key: "JANEIRO", label: "Janeiro", short: "JAN" },
        { number: 2, key: "FEVEREIRO", label: "Fevereiro", short: "FEV" },
        { number: 3, key: "MARCO", label: "Março", short: "MAR" },
        { number: 4, key: "ABRIL", label: "Abril", short: "ABR" },
        { number: 5, key: "MAIO", label: "Maio", short: "MAI" },
        { number: 6, key: "JUNHO", label: "Junho", short: "JUN" },
        { number: 7, key: "JULHO", label: "Julho", short: "JUL" },
        { number: 8, key: "AGOSTO", label: "Agosto", short: "AGO" },
        { number: 9, key: "SETEMBRO", label: "Setembro", short: "SET" },
        { number: 10, key: "OUTUBRO", label: "Outubro", short: "OUT" },
        { number: 11, key: "NOVEMBRO", label: "Novembro", short: "NOV" },
        { number: 12, key: "DEZEMBRO", label: "Dezembro", short: "DEZ" },
    ];

    function normalize(value) {
        return String(value ?? "")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-zA-Z0-9]+/g, "_")
            .replace(/^_+|_+$/g, "")
            .toUpperCase();
    }

    function cleanText(value) {
        return String(value ?? "")
            .replace(/\r/g, "")
            .replace(/[ \t]+/g, " ")
            .replace(/\n{3,}/g, "\n\n")
            .trim();
    }

    function usableText(value) {
        const text = cleanText(value);
        const key = normalize(text);
        if (!text || ["N_A", "NA", "NAO_TEM", "NO", "NONE", "NULL"].includes(key)) return "";
        return text;
    }

    function slugify(value) {
        return normalize(value).toLowerCase().replaceAll("_", "-") || "conteudo";
    }

    function uniqueId(base, seen) {
        let candidate = slugify(base);
        let suffix = 2;
        while (seen.has(candidate)) {
            candidate = `${slugify(base)}-${suffix}`;
            suffix += 1;
        }
        seen.add(candidate);
        return candidate;
    }

    function findEdition(text) {
        const normalized = normalize(text);
        for (const month of MONTHS) {
            const match = normalized.match(new RegExp(`(?:^|_)${month.key}(?:_|$).*?(20\\d{2})|(?:20\\d{2}).*?(?:^|_)${month.key}(?:_|$)`));
            if (match) {
                const yearMatch = normalized.match(/20\d{2}/);
                if (yearMatch) return { month, year: Number(yearMatch[0]) };
            }
        }
        return null;
    }

    function detectEdition(sheets, fileName, report) {
        const scores = new Map();
        function add(candidate, weight) {
            if (!candidate) return;
            const key = `${candidate.year}-${candidate.month.number}`;
            const current = scores.get(key) || { ...candidate, score: 0 };
            current.score += weight;
            scores.set(key, current);
        }

        Object.keys(sheets).forEach(name => add(findEdition(name), 6));
        add(findEdition(fileName), 4);
        Object.values(sheets).forEach(rows => {
            rows.slice(0, 12).forEach(row => row.slice(0, 12).forEach(cell => add(findEdition(cell), 1)));
        });

        const edition = [...scores.values()].sort((a, b) => b.score - a.score)[0];
        if (edition) return edition;

        const now = new Date();
        report.push({ level: "error", message: "Não foi possível identificar o mês e o ano da edição pela planilha ou pelo nome do arquivo." });
        return { month: MONTHS[now.getMonth()], year: now.getFullYear(), score: 0 };
    }

    function sheetKey(name) {
        return normalize(name).replace(/_20\d{2}$/, "");
    }

    function findSheet(sheets, predicate) {
        const name = Object.keys(sheets).find(candidate => predicate(sheetKey(candidate), candidate));
        return name ? { name, rows: sheets[name] } : null;
    }

    function findHeader(rows, requiredGroups) {
        for (let rowIndex = 0; rowIndex < Math.min(rows.length, 18); rowIndex += 1) {
            const normalizedRow = rows[rowIndex].map(normalize);
            const found = requiredGroups.every(group => group.some(alias => normalizedRow.some(cell => cell.includes(alias))));
            if (found) return { rowIndex, row: rows[rowIndex], normalizedRow };
        }
        return null;
    }

    function columnIndex(header, aliases) {
        const normalizedRow = header.row.map(normalize);
        return normalizedRow.findIndex(cell => aliases.some(alias => cell.includes(alias)));
    }

    function cell(row, index) {
        return index >= 0 ? row[index] : null;
    }

    function excelDate(value) {
        if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
        if (typeof value === "number" && value > 1000) return new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86400000);
        return null;
    }

    function formatDate(value, edition) {
        const date = excelDate(value);
        if (date) return `${String(date.getUTCDate()).padStart(2, "0")}/${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
        const text = usableText(value);
        if (!text) return `Disponível em ${edition.month.label.toLowerCase()}`;
        const slashDate = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\b/);
        if (slashDate) return `${slashDate[1].padStart(2, "0")}/${slashDate[2].padStart(2, "0")}`;
        return text;
    }

    function formatTime(value) {
        if (value instanceof Date && !Number.isNaN(value.getTime())) {
            return `${String(value.getUTCHours()).padStart(2, "0")}h${String(value.getUTCMinutes()).padStart(2, "0")}`.replace(/h00$/, "h");
        }
        if (typeof value === "number" && value >= 0 && value < 1) {
            const totalMinutes = Math.round(value * 24 * 60);
            const hours = Math.floor(totalMinutes / 60) % 24;
            const minutes = totalMinutes % 60;
            return `${hours}h${minutes ? String(minutes).padStart(2, "0") : ""}`;
        }
        const text = usableText(value);
        if (!text || /TBC|TBD|CONFIRMAR/i.test(text)) return "Horário a confirmar";
        return text.replace(/(\d{1,2})h(\d{2})min/gi, "$1h$2").replace(/min\b/gi, "");
    }

    function cleanPlatform(value) {
        const text = cleanText(value).replaceAll("_", " ");
        const key = normalize(text);
        const known = {
            APPLE_TV: "Apple TV",
            PRIMEVIDEO: "Prime Video",
            PRIME_VIDEO: "Prime Video",
            HBO_HBOMAX: "HBO e HBO Max",
            HBO_HBO_MAX: "HBO e HBO Max",
            HBOMAX: "HBO Max",
            HBO_MAX: "HBO Max",
            DISNEY: "Disney+",
            PARAMOUNT: "Paramount+",
            GLOBOPLAY: "Globoplay",
            NETFLIX: "Netflix",
            MULTISHOW: "Multishow",
            CANAL_BRASIL: "Canal Brasil",
            DIRETO_DOS_CINEMAS: "Direto dos Cinemas",
            GNT: "GNT",
            AMC: "AMC",
            UNIVERSAL: "Universal+",
        };
        return known[key] || text.replace(/\s+/g, " ").trim();
    }

    function displayTitle(value) {
        return cleanText(value)
            .replace(/\s+T(\d+)(?=\s*:|$)/i, " — Temporada $1")
            .replace(/\s{2,}/g, " ")
            .trim();
    }

    function searchTitle(value) {
        return cleanText(value)
            .replace(/\s+T\d+(?:\s*:.*)?$/i, "")
            .replace(/\s+—\s+Temporada\s+\d+(?:\s*:.*)?$/i, "")
            .trim();
    }

    function inferFormat(title) {
        if (/temporada|\bT\d+\b/i.test(title)) return "Série";
        if (/festival|prêmio|ao vivo/i.test(title)) return "Evento";
        return "Filme ou programa";
    }

    function parseTop(sheet, edition, report) {
        if (!sheet) {
            report.push({ level: "error", message: "A aba TOP_GERAL não foi encontrada." });
            return [];
        }
        const header = findHeader(sheet.rows, [["CONTEUDO"], ["CANAL"], ["PRIORIDADE"]]);
        if (!header) {
            report.push({ level: "error", message: `A aba ${sheet.name} não possui os cabeçalhos esperados de conteúdo, canal e prioridade.` });
            return [];
        }
        const titleColumn = columnIndex(header, ["CONTEUDO"]);
        const channelColumn = columnIndex(header, ["CANAL"]);
        const priorityColumn = columnIndex(header, ["PRIORIDADE"]);
        const ids = new Set();

        const items = sheet.rows.slice(header.rowIndex + 1).map(row => {
            const raw = usableText(cell(row, titleColumn));
            if (!raw) return null;
            const parenthetical = raw.match(/^(.*)\(([^,()]+),\s*(\d{1,2}\/\d{1,2})\)\s*$/);
            const rawTitle = parenthetical ? parenthetical[1].trim() : raw;
            const platform = cleanPlatform(parenthetical?.[2] || cell(row, channelColumn));
            const priorityValue = normalize(cell(row, priorityColumn));
            const priority = priorityValue.includes("MUITO_ALTA") || priorityValue.startsWith("1_")
                ? "Imperdível"
                : priorityValue.includes("ALTA") || priorityValue.startsWith("2_") ? "Destaque" : "No radar";
            const title = displayTitle(rawTitle);
            return {
                id: uniqueId(title, ids),
                title,
                searchTitle: searchTitle(rawTitle),
                platform: platform || "Canal a confirmar",
                date: parenthetical?.[3] || formatDate(null, edition),
                priority,
                format: inferFormat(rawTitle),
            };
        }).filter(Boolean);

        if (items.length < 5) report.push({ level: "error", message: `A aba ${sheet.name} trouxe apenas ${items.length} destaque(s); são necessários pelo menos cinco.` });
        return items;
    }

    function inferLiveKind(title) {
        if (/UFC|MLB|UEFA|CHAMPIONS|FIGHT NIGHT/i.test(title)) return "Esporte";
        if (/JOÃO ROCK|SHOW|MÚSICA/i.test(title)) return "Música";
        if (/PRÊMIO|FESTIVAL DE GRAMADO|CINEMA/i.test(title)) return "Cinema";
        return "Programa";
    }

    function parseLive(sheet, edition, report) {
        if (!sheet) {
            report.push({ level: "warning", message: "A aba TOP_AO-VIVO não foi encontrada; a seção de eventos ficará vazia." });
            return [];
        }
        const header = findHeader(sheet.rows, [["CONTEUDO"], ["CANAL"], ["DATA"], ["HORA"]]);
        if (!header) {
            report.push({ level: "warning", message: `Não foi possível reconhecer os cabeçalhos da aba ${sheet.name}.` });
            return [];
        }
        const columns = {
            title: columnIndex(header, ["CONTEUDO"]),
            platform: columnIndex(header, ["CANAL"]),
            date: columnIndex(header, ["DATA"]),
            time: columnIndex(header, ["HORA"]),
        };
        return sheet.rows.slice(header.rowIndex + 1).map(row => {
            const title = usableText(cell(row, columns.title));
            if (!title) return null;
            return {
                title: displayTitle(title.replace(/\s*-\s*EP\s+AO\s+VIVO/i, " — episódio ao vivo")),
                platform: cleanPlatform(cell(row, columns.platform)) || "Canal a confirmar",
                date: formatDate(cell(row, columns.date), edition),
                time: formatTime(cell(row, columns.time)),
                kind: inferLiveKind(title),
            };
        }).filter(Boolean);
    }

    function normalizeChannel(value) {
        return cleanText(value)
            .replace(/\bPremeire\b/gi, "Premiere")
            .replace(/\bPremire\b/gi, "Premiere")
            .replace(/\bYoutube\b/gi, "YouTube")
            .replace(/\bSportv\b/g, "sportv")
            .replace(/\s*\([^)]*\)\s*$/g, "")
            .trim();
    }

    function splitChannels(value) {
        return cleanText(value)
            .replace(/^FINAL\s*[–-]\s*/i, "")
            .split(/\s*,\s*|\s+e\s+/i)
            .map(normalizeChannel)
            .filter(channel => channel && !/^CANAIS?$/i.test(channel));
    }

    function competitionFromHeading(line) {
        const key = normalize(line);
        if (key.includes("LIBERTAD")) return "Copa Libertadores · Oitavas";
        if (key.includes("SULAMERICANA")) return "Copa Sul-Americana · Oitavas";
        if (key.includes("COPA_DO_BRASIL")) return "Copa do Brasil · Oitavas";
        if (key.includes("BRASILEIRAO") && key.includes("SERIE_A")) return "Brasileirão · Série A";
        if (key.includes("BRASILEIRO") && key.includes("SERIE_B")) return "Brasileiro · Série B";
        if (key.includes("BRASILEIRO") && key.includes("SERIE_C")) return "Brasileiro · Série C";
        if (key.includes("FORMULA_1")) return "Fórmula 1";
        if (key.includes("MOTO_GP")) return "MotoGP";
        if (key.includes("FORMULA_INDY")) return "Fórmula Indy";
        if (key.includes("VOLEI")) return "Liga das Nações de Vôlei";
        if (key === "UFC") return "UFC";
        if (key.includes("TENIS") || key.includes("US_OPEN")) return "Tênis · US Open";
        if (key.includes("DIAMOND_LEAGUE")) return "Diamond League";
        if (key.includes("SURFE")) return "WSL · Surfe";
        return "";
    }

    function categoryFromCompetition(competition) {
        if (/Copa|Brasileir|Libertadores|Sul-Americana/i.test(competition)) return "Futebol";
        if (/Fórmula|MotoGP/i.test(competition)) return "Motores";
        if (/UFC/i.test(competition)) return "Lutas";
        return "Outros";
    }

    function stripCompetitionPrefix(value) {
        const parts = cleanText(value).split(/\s+[–-]\s+/).filter(Boolean);
        if (parts.length > 1) {
            const first = normalize(parts[0]);
            if (/COPA|BRASILEIR|LIBERTADOR|SERIE|FORMULA|MOTOGP|UFC|WSL|LIGA_DAS_NACOES/.test(first)) return parts.slice(1).join(" — ");
        }
        return cleanText(value);
    }

    function parseSportsEvent(line, competition) {
        const dayMatch = line.match(/^\s*DIA\s*(\d{1,2})\b/i);
        if (!dayMatch) return null;
        const day = Number(dayMatch[1]);
        let rest = line.slice(dayMatch[0].length).replace(/^\s*[–-]\s*/, "").trim();
        const timeMatch = rest.match(/\b(\d{1,2}h(?:\d{2})?)\b/i);
        let titlePart = "";
        let channelPart = "";
        let time = "Horário a confirmar";

        if (timeMatch) {
            time = timeMatch[1].toLowerCase();
            titlePart = rest.slice(0, timeMatch.index).replace(/[\s,–-]+$/g, "");
            channelPart = rest.slice((timeMatch.index || 0) + timeMatch[0].length).replace(/^[\s,–-]+/g, "");
        } else {
            const commaIndex = rest.indexOf(",");
            if (commaIndex >= 0) {
                titlePart = rest.slice(0, commaIndex);
                channelPart = rest.slice(commaIndex + 1);
            } else {
                titlePart = rest;
            }
        }

        let title = stripCompetitionPrefix(titlePart).replace(/[\s,–-]+$/g, "").trim();
        if (/\bx\s*$/i.test(title)) title = `${title} adversário a confirmar`;
        if (!title || normalize(title) === normalize(competition)) title = /VOLEI/i.test(competition) ? "Final" : competition;
        const channels = splitChannels(channelPart);
        return {
            day,
            category: categoryFromCompetition(competition),
            competition,
            title,
            time,
            channels: channels.length ? channels : ["Transmissão a confirmar"],
            pending: time === "Horário a confirmar" || /A_CONFIRMAR/i.test(normalize(title)) || channels.length === 0,
            featured: (/CRUZEIRO X FLAMENGO/i.test(title) && day <= 16) || /UFC 330/i.test(`${competition} ${title}`) || /GP DA HOLANDA/i.test(title),
        };
    }

    function parseSports(sheet, report) {
        if (!sheet) {
            report.push({ level: "error", message: "A aba ESPORTES não foi encontrada." });
            return [];
        }
        const lines = sheet.rows
            .map(row => row.map(usableText).filter(Boolean).join(" "))
            .filter(Boolean);
        const events = [];
        let competition = "Futebol";
        for (const line of lines) {
            if (normalize(line).includes("DESTAQUES_SEMANAIS")) break;
            const heading = competitionFromHeading(line);
            if (heading && !/^\s*DIA\b/i.test(line)) {
                competition = heading;
                continue;
            }
            const event = parseSportsEvent(line, competition);
            if (event) events.push(event);
        }
        const deduplicated = [];
        const seen = new Set();
        events.forEach(event => {
            const key = `${event.day}|${normalize(event.title)}`;
            if (!seen.has(key)) {
                seen.add(key);
                deduplicated.push(event);
            }
        });
        if (!deduplicated.length) report.push({ level: "error", message: `Nenhum evento foi reconhecido na aba ${sheet.name}.` });
        return deduplicated.sort((a, b) => a.day - b.day || a.time.localeCompare(b.time));
    }

    function imdbScore(value) {
        if (typeof value === "number" && value >= 0 && value <= 10) return value.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
        const text = usableText(value);
        const match = text.match(/(?:nota\s*)?([0-9](?:[,.][0-9])?)(?!\d)/i);
        return match ? match[1].replace(".", ",") : "";
    }

    function editorialScore(item) {
        return (item.synopsis ? 5 : 0) + (item.editorial ? 4 : 0) + (item.imdb ? 2 : 0) + Math.max(0, 6 - Number(item.rank || 6));
    }

    function selectEditorial(items, limit = 18) {
        const sorted = [...items].sort((a, b) => editorialScore(b) - editorialScore(a) || Number(a.rank || 99) - Number(b.rank || 99));
        const selected = [];
        const usedPlatforms = new Set();
        sorted.forEach(item => {
            if (selected.length >= limit || usedPlatforms.has(normalize(item.platform))) return;
            selected.push(item);
            usedPlatforms.add(normalize(item.platform));
        });
        sorted.forEach(item => {
            if (selected.length >= limit || selected.includes(item)) return;
            selected.push(item);
        });
        return selected;
    }

    function guideDate(value, edition) {
        return usableText(value) || excelDate(value) ? formatDate(value, edition) : "";
    }

    function guideTime(value) {
        return usableText(value) || excelDate(value) || typeof value === "number" ? formatTime(value) : "";
    }

    function yesNoValue(value) {
        const text = usableText(value);
        const key = normalize(text);
        if (["SIM", "YES", "S"].includes(key)) return "Sim";
        if (["NAO", "NO", "N"].includes(key)) return "Não";
        return text;
    }

    function titleMatchCandidates(value) {
        const source = cleanText(value).replace(/\n+/g, " ");
        const candidates = new Set([source]);
        const beforeTranslation = source.replace(/\s*\([^)]{4,}\)\s*/g, " ").trim();
        if (beforeTranslation) candidates.add(beforeTranslation);
        const firstParenthetical = source.split(/\s+\(/)[0].trim();
        if (firstParenthetical) candidates.add(firstParenthetical);
        const withoutLabels = source
            .replace(/\b(?:NOVA S[ÉE]RIE|NOVA TEMPORADA|NOVOS? EPIS[ÓO]DIOS|ESTREIA|EXCLUSIVO|ORIGINAL)\b.*$/i, "")
            .replace(/\s+[—-]\s+TEMPORADA\s+\d+.*$/i, "")
            .trim();
        if (withoutLabels) candidates.add(withoutLabels);
        return [...candidates]
            .map(normalize)
            .filter(candidate => candidate.length >= 5 && (candidate.includes("_") || candidate.length >= 8 || candidate === "KAFKA"));
    }

    function roadmapDateForColumn(rows, columnIndexValue, edition) {
        const day = Number(rows?.[2]?.[columnIndexValue]);
        if (!Number.isInteger(day) || day < 1 || day > 31) return "";
        let month = edition.month.number;
        if (columnIndexValue < 4 && day >= 20) month = month === 1 ? 12 : month - 1;
        return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}`;
    }

    function roadmapWeekMap(rows, edition) {
        const byColumn = new Map();
        const definitions = new Map();
        let currentWeek = null;
        const maxColumns = Math.max(rows?.[1]?.length || 0, rows?.[2]?.length || 0);
        for (let column = 2; column < maxColumns; column += 1) {
            const weekMatch = normalize(rows?.[1]?.[column]).match(/SEMANA_(\d+)/);
            if (weekMatch) currentWeek = Number(weekMatch[1]);
            const date = roadmapDateForColumn(rows, column, edition);
            const dateMatch = date.match(/^(\d{2})\/(\d{2})$/);
            if (!currentWeek || !dateMatch || Number(dateMatch[2]) !== edition.month.number) continue;
            byColumn.set(column, currentWeek);
            const definition = definitions.get(currentWeek) || { number: currentWeek, label: `Semana ${String(currentWeek).padStart(2, "0")}`, days: [] };
            const day = Number(dateMatch[1]);
            if (!definition.days.includes(day)) definition.days.push(day);
            definitions.set(currentWeek, definition);
        }
        return {
            byColumn,
            weeks: [...definitions.values()].sort((a, b) => a.number - b.number).map(week => ({ ...week, days: week.days.sort((a, b) => a - b) })),
        };
    }

    function parseRoadmap(sheet, edition) {
        if (!sheet) return { entries: [], weeks: [] };
        const entries = [];
        const weekMap = roadmapWeekMap(sheet.rows, edition);
        sheet.rows.forEach((row, rowIndex) => {
            if (rowIndex < 5) return;
            const service = cleanPlatform(usableText(row[1]));
            row.slice(2).forEach((value, offset) => {
                const content = usableText(value);
                if (!content) return;
                const column = offset + 2;
                entries.push({
                    service: service || "Calendário da Curadoria",
                    date: roadmapDateForColumn(sheet.rows, column, edition),
                    week: weekMap.byColumn.get(column) || null,
                    text: content,
                    matchText: `_${normalize(content)}_`,
                    row: rowIndex + 1,
                    column: column + 1,
                });
            });
        });
        return { entries, weeks: weekMap.weeks };
    }

    function weekFromDate(value, weeks, edition) {
        const match = String(value || "").match(/\b(\d{1,2})\/(\d{1,2})\b/);
        if (!match || Number(match[2]) !== edition.month.number) return null;
        const day = Number(match[1]);
        return weeks.find(week => week.days.includes(day))?.number || null;
    }

    function crossWithRoadmap(items, roadmapEntries, weeks, edition) {
        return items.map(item => {
            const candidates = titleMatchCandidates(item.sourceTitle || item.title);
            const matches = roadmapEntries.filter(entry => candidates.some(candidate => entry.matchText.includes(`_${candidate}_`)));
            const uniqueMatches = matches.filter((entry, index, array) => array.findIndex(other => other.row === entry.row && other.column === entry.column) === index);
            const status = item.grouped ? "review" : uniqueMatches.length >= 1 ? "confirmed" : "curadoria-only";
            const match = uniqueMatches[0] || null;
            const matchedWeeks = [...new Set(uniqueMatches.map(entry => entry.week).filter(Boolean))].sort((a, b) => a - b);
            const fallbackWeek = weekFromDate(item.date, weeks, edition);
            const itemWeeks = matchedWeeks.length ? matchedWeeks : fallbackWeek ? [fallbackWeek] : [];
            const richFields = [item.synopsis, item.insight, item.imdb !== "—" ? item.imdb : "", item.tips].filter(Boolean).length;
            return {
                ...item,
                week: itemWeeks[0] || null,
                weeks: itemWeeks,
                completeness: richFields >= 3 ? "complete" : richFields >= 2 ? "partial" : "basic",
                roadmap: {
                    status,
                    matched: Boolean(match),
                    service: match?.service || "",
                    date: match?.date || "",
                    reference: match?.text || "",
                    occurrences: uniqueMatches.length,
                    weeks: matchedWeeks,
                },
            };
        });
    }

    function parseEditorial(sheet, edition, report) {
        if (!sheet) {
            report.push({ level: "error", message: "A aba CURADORIA não foi encontrada." });
            return { selected: [], items: [], total: 0, bundled: 0 };
        }
        const header = findHeader(sheet.rows, [["NOME_DO_CONTEUDO"], ["GENERO"], ["SINOPSE"]]);
        if (!header) {
            report.push({ level: "error", message: `A aba ${sheet.name} não possui os cabeçalhos editoriais esperados.` });
            return { selected: [], items: [], total: 0, bundled: 0 };
        }
        const columns = {
            partner: columnIndex(header, ["PARCEIRO"]),
            channel: columnIndex(header, ["CANAL"]),
            channelNumber: columnIndex(header, ["NO_CANAL"]),
            title: columnIndex(header, ["NOME_DO_CONTEUDO"]),
            rank: columnIndex(header, ["RANKING", "ORDEM_DE_RELEVANCIA"]),
            genre: columnIndex(header, ["GENERO"]),
            synopsis: columnIndex(header, ["SINOPSE"]),
            date: columnIndex(header, ["DATA"]),
            time: columnIndex(header, ["HORARIO"]),
            recurrence: columnIndex(header, ["RECORRENCIA"]),
            vodEntry: columnIndex(header, ["DATA_DE_ENTRADA_NO_NOW"]),
            format: columnIndex(header, ["FORMATO_VOD"]),
            previousNow: columnIndex(header, ["ANTERIORES_NO_NOW"]),
            path: columnIndex(header, ["CAMINHO", "PASTA"]),
            live: columnIndex(header, ["LIVESTREAMING"]),
            insight: columnIndex(header, ["INSIGHTS", "REFERENCIAS"]),
            imdb: columnIndex(header, ["IMDB_REVIEWS", "IMDB"]),
            imdbUrl: columnIndex(header, ["IMDB_SITE"]),
            tips: columnIndex(header, ["DICAS_E_CURIOSIDADES"]),
        };
        const ids = new Set();
        const seenTitles = new Set();
        let bundled = 0;
        const items = [];
        sheet.rows.slice(header.rowIndex + 1).forEach(row => {
            const rawTitle = usableText(cell(row, columns.title));
            if (!rawTitle) return;
            const grouped = rawTitle.length > 160 || rawTitle.split("\n").filter(Boolean).length > 3;
            if (grouped) bundled += 1;
            const title = displayTitle(rawTitle.replace(/\n+/g, " "));
            const duplicateKey = normalize(title);
            if (seenTitles.has(duplicateKey)) return;
            seenTitles.add(duplicateKey);
            const insight = usableText(cell(row, columns.insight));
            const tips = usableText(cell(row, columns.tips));
            const editorial = [insight, tips].filter(Boolean).filter((value, index, array) => array.indexOf(value) === index).join(" ").slice(0, 620);
            const partner = usableText(cell(row, columns.partner));
            const channel = usableText(cell(row, columns.channel));
            const platform = cleanPlatform(channel) || cleanPlatform(partner) || "Canal a confirmar";
            const synopsis = usableText(cell(row, columns.synopsis));
            const imdb = imdbScore(cell(row, columns.imdb));
            items.push({
                id: uniqueId(title, ids),
                title,
                sourceTitle: rawTitle,
                searchTitle: searchTitle(title),
                partner,
                platform,
                channelNumber: usableText(cell(row, columns.channelNumber)),
                date: guideDate(cell(row, columns.date), edition),
                time: guideTime(cell(row, columns.time)),
                recurrence: usableText(cell(row, columns.recurrence)),
                vodEntry: guideDate(cell(row, columns.vodEntry), edition),
                format: usableText(cell(row, columns.format)),
                previousNow: yesNoValue(cell(row, columns.previousNow)),
                path: usableText(cell(row, columns.path)),
                live: yesNoValue(cell(row, columns.live)),
                genre: usableText(cell(row, columns.genre)) || "Conteúdo",
                imdb: imdb || "—",
                imdbUrl: usableText(cell(row, columns.imdbUrl)),
                synopsis,
                insight,
                tips,
                grouped,
                editorial: editorial || "Selecionado entre os destaques editoriais do parceiro para esta edição.",
                rank: Number(cell(row, columns.rank)) || 99,
            });
        });

        if (bundled) report.push({ level: "warning", message: `${bundled} linha(s) com vários títulos agrupados foram mantidas no guia e sinalizadas para conferência.` });
        const withoutSynopsis = items.filter(item => !item.synopsis).length;
        if (withoutSynopsis) report.push({ level: "warning", message: `${withoutSynopsis} título(s) não possuem sinopse e serão exibidos com uma mensagem de pendência.` });
        const selected = selectEditorial(items).map(item => ({
            id: item.id,
            title: item.title,
            searchTitle: item.searchTitle,
            platform: item.platform,
            date: item.date || `Disponível em ${edition.month.label.toLowerCase()}`,
            genre: item.genre,
            imdb: item.imdb,
            synopsis: item.synopsis || "Sinopse ainda não fornecida pela Curadoria.",
            editorial: item.editorial,
            rank: item.rank,
        }));
        return { selected, items, total: items.length, bundled };
    }

    function featuredWeek(events, edition) {
        if (!events.length) return { start: 1, end: 7, label: `1 a 7 de ${edition.month.label.toLowerCase()}` };
        const now = new Date();
        let start = Math.min(...events.map(event => event.day));
        if (now.getFullYear() === edition.year && now.getMonth() + 1 === edition.month.number) start = Math.max(1, now.getDate());
        const hasInRange = events.some(event => event.day >= start && event.day <= start + 6);
        if (!hasInRange) start = events.find(event => event.day >= start)?.day || Math.min(...events.map(event => event.day));
        const end = Math.min(31, start + 6);
        return { start, end, label: `${start} a ${end} de ${edition.month.label.toLowerCase()}` };
    }

    function convert(sheets, fileName = "curadoria.xlsx") {
        const report = [];
        const edition = detectEdition(sheets, fileName, report);
        const topSheet = findSheet(sheets, key => key.includes("TOP_GERAL"));
        const liveSheet = findSheet(sheets, key => key.includes("TOP_AO_VIVO") || key.includes("TOP_AOVIVO"));
        const sportsSheet = findSheet(sheets, key => key.startsWith("ESPORTES"));
        const editorialSheet = findSheet(sheets, key => key.startsWith("CURADORIA") && !key.includes("TOP"));
        const roadmapSheet = findSheet(sheets, key => key.startsWith("ROADMAP"));

        const highlights = parseTop(topSheet, edition, report);
        const live = parseLive(liveSheet, edition, report);
        const sports = parseSports(sportsSheet, report);
        const editorialResult = parseEditorial(editorialSheet, edition, report);
        const roadmapResult = parseRoadmap(roadmapSheet, edition);
        const guideItems = crossWithRoadmap(editorialResult.items, roadmapResult.entries, roadmapResult.weeks, edition);
        const editionLabel = `${edition.month.label} ${edition.year}`;

        const data = {
            edition: editionLabel,
            editionKey: `${edition.year}-${String(edition.month.number).padStart(2, "0")}`,
            monthNumber: edition.month.number,
            monthShort: edition.month.short,
            updatedLabel: `Atualização da Curadoria · ${editionLabel}`,
            sourceFile: fileName,
            generatedAt: new Date().toISOString(),
            featuredWeek: featuredWeek(sports, edition),
            highlights,
            live,
            editorial: editorialResult.selected.map(({ rank, ...item }) => item),
            sports,
        };

        const guideData = {
            edition: editionLabel,
            editionKey: data.editionKey,
            monthShort: edition.month.short,
            sourceFile: fileName,
            sourceSheets: {
                editorial: editorialSheet?.name || "",
                roadmap: roadmapSheet?.name || "",
            },
            generatedAt: data.generatedAt,
            weeks: roadmapResult.weeks.map(week => ({
                ...week,
                count: guideItems.filter(item => item.weeks.includes(week.number)).length,
            })),
            summary: {
                total: guideItems.length,
                confirmed: guideItems.filter(item => item.roadmap.status === "confirmed").length,
                review: guideItems.filter(item => item.roadmap.status === "review").length,
                curadoriaOnly: guideItems.filter(item => item.roadmap.status === "curadoria-only").length,
                complete: guideItems.filter(item => item.completeness === "complete").length,
                undated: guideItems.filter(item => !item.weeks.length).length,
            },
            items: guideItems,
        };

        const sheetStatuses = [
            { label: "Destaques gerais", found: Boolean(topSheet), sheet: topSheet?.name || "Não encontrada" },
            { label: "Eventos ao vivo", found: Boolean(liveSheet), sheet: liveSheet?.name || "Não encontrada" },
            { label: "Esportes", found: Boolean(sportsSheet), sheet: sportsSheet?.name || "Não encontrada" },
            { label: "Conteúdo editorial", found: Boolean(editorialSheet), sheet: editorialSheet?.name || "Não encontrada" },
            { label: "Calendário ROADMAP", found: Boolean(roadmapSheet), sheet: roadmapSheet?.name || "Não encontrada" },
        ];
        const stats = {
            highlights: highlights.length,
            live: live.length,
            sports: sports.length,
            editorial: editorialResult.selected.length,
            editorialAvailable: editorialResult.total,
            guide: guideItems.length,
            roadmapMatched: guideData.summary.confirmed,
            roadmapReview: guideData.summary.review,
            pendingSports: sports.filter(item => item.pending).length,
        };
        const blocking = report.some(item => item.level === "error");
        if (!blocking) report.unshift({ level: "success", message: `Planilha reconhecida como edição ${editionLabel} e pronta para prévia.` });
        return { data, guideData, report, stats, sheetStatuses, blocking };
    }

    function serialize(data) {
        const source = String(data.sourceFile || "planilha de curadoria").replace(/[\r\n]+/g, " ");
        return `(function () {\n    "use strict";\n\n    // Gerado automaticamente a partir de: ${source}\n    window.CURADORIA_DATA = Object.freeze(${JSON.stringify(data, null, 4)});\n})();\n`;
    }

    function serializeGuide(data) {
        const source = String(data.sourceFile || "planilha de curadoria").replace(/[\r\n]+/g, " ");
        return `(function () {\n    "use strict";\n\n    // Guia gerado automaticamente a partir de: ${source}\n    window.CURADORIA_GUIDE_DATA = Object.freeze(${JSON.stringify(data, null, 4)});\n})();\n`;
    }

    root.CuradoriaImportCore = Object.freeze({ convert, serialize, serializeGuide });
})(typeof window !== "undefined" ? window : globalThis);
