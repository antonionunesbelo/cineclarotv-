(async function () {
    "use strict";

    document.documentElement.style.visibility = "hidden";
    try {
        const session = await fetch("/api/admin/session", { credentials: "same-origin", cache: "no-store" });
        if (!session.ok) {
            window.location.replace("admin.html?returnTo=importador-curadoria.html");
            return;
        }
    } catch {
        window.location.replace("admin.html?returnTo=importador-curadoria.html");
        return;
    }
    document.documentElement.style.visibility = "";

    const Core = window.CuradoriaImportCore;
    const currentEdition = window.CURADORIA_DATA || null;
    const pendingPublishKey = "cineclaro_pending_curadoria_publish";
    let analysis = null;
    let selectedFile = null;

    const elements = {
        dropZone: document.getElementById("importDropZone"),
        fileInput: document.getElementById("curadoriaFile"),
        chooseButton: document.getElementById("chooseFileButton"),
        selectedFile: document.getElementById("selectedFile"),
        analyzeButton: document.getElementById("analyzeButton"),
        resetButton: document.getElementById("resetImportButton"),
        progress: document.getElementById("importProgress"),
        result: document.getElementById("importResult"),
        edition: document.getElementById("importEdition"),
        stats: document.getElementById("importStats"),
        sheets: document.getElementById("sheetValidation"),
        messages: document.getElementById("validationMessages"),
        highlightsPreview: document.getElementById("highlightsPreview"),
        sportsPreview: document.getElementById("sportsPreview"),
        previewButton: document.getElementById("previewEditionButton"),
        previewGuideButton: document.getElementById("previewGuideButton"),
        applyButton: document.getElementById("applyEditionButton"),
        publishProgress: document.getElementById("publishProgress"),
        publishProgressLabel: document.getElementById("publishProgressLabel"),
        publishProgressValue: document.getElementById("publishProgressValue"),
        publishProgressBar: document.getElementById("publishProgressBar"),
        publishHomeButton: document.getElementById("publishHomeButton"),
        downloadButton: document.getElementById("downloadDataButton"),
        applyHelp: document.getElementById("applyHelp"),
        finalStatus: document.getElementById("importFinalStatus"),
    };

    function escapeHtml(value) {
        return String(value ?? "")
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#039;");
    }

    function setProgress(message, active = true) {
        elements.progress.hidden = !active;
        elements.progress.innerHTML = active ? `<span class="loading-spinner" aria-hidden="true"></span><span>${escapeHtml(message)}</span>` : "";
    }

    function setStatus(message, kind = "success") {
        elements.finalStatus.hidden = false;
        elements.finalStatus.className = `import-final-status ${kind}`;
        elements.finalStatus.innerHTML = message;
    }

    function resetStatus() {
        elements.finalStatus.hidden = true;
        elements.finalStatus.textContent = "";
    }

    function validateFile(file) {
        if (!file) return "Selecione uma planilha.";
        if (!/\.(xlsx|xlsm|xls)$/i.test(file.name)) return "Escolha um arquivo Excel no formato .xlsx, .xlsm ou .xls.";
        if (file.size > 30 * 1024 * 1024) return "O arquivo ultrapassa o limite de 30 MB.";
        return "";
    }

    function selectFile(file) {
        const error = validateFile(file);
        resetStatus();
        analysis = null;
        elements.result.hidden = true;
        if (error) {
            selectedFile = null;
            elements.selectedFile.innerHTML = `<span class="file-error">${escapeHtml(error)}</span>`;
            elements.analyzeButton.disabled = true;
            return;
        }
        selectedFile = file;
        const sizeMb = (file.size / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
        elements.selectedFile.innerHTML = `<span class="selected-file-icon" aria-hidden="true">XLSX</span><span><strong>${escapeHtml(file.name)}</strong><small>${sizeMb} MB · pronto para análise</small></span>`;
        elements.analyzeButton.disabled = false;
    }

    function sheetsFromWorkbook(workbook) {
        return Object.fromEntries(workbook.SheetNames.map(name => [
            name,
            window.XLSX.utils.sheet_to_json(workbook.Sheets[name], { header: 1, raw: true, defval: null, blankrows: false }),
        ]));
    }

    function statMarkup(label, value, detail) {
        return `<div class="import-stat"><strong>${Number(value).toLocaleString("pt-BR")}</strong><span>${escapeHtml(label)}</span><small>${escapeHtml(detail)}</small></div>`;
    }

    function renderAnalysis(result) {
        const { data, stats, sheetStatuses, report, blocking } = result;
        elements.edition.innerHTML = `
            <span class="import-edition-kicker">Edição identificada</span>
            <strong>${escapeHtml(data.edition)}</strong>
            <small>${escapeHtml(selectedFile.name)}</small>`;
        elements.stats.innerHTML = [
            statMarkup("destaques", stats.highlights, "prioridades do mês"),
            statMarkup("eventos ao vivo", stats.live, "datas e transmissões"),
            statMarkup("eventos esportivos", stats.sports, `${stats.pendingSports} a confirmar`),
            statMarkup("escolhas editoriais", stats.editorial, `${stats.editorialAvailable} disponíveis na fonte`),
            statMarkup("itens no guia", stats.guide, `${stats.roadmapMatched} confirmados no ROADMAP`),
        ].join("");
        elements.sheets.innerHTML = sheetStatuses.map(status => `
            <li class="${status.found ? "found" : "missing"}">
                <span aria-hidden="true">${status.found ? "✓" : "!"}</span>
                <span><strong>${escapeHtml(status.label)}</strong><small>${escapeHtml(status.sheet)}</small></span>
            </li>`).join("");
        elements.messages.innerHTML = report.map(item => `
            <li class="${escapeHtml(item.level)}"><span aria-hidden="true">${item.level === "success" ? "✓" : item.level === "error" ? "×" : "!"}</span>${escapeHtml(item.message)}</li>`).join("");

        elements.highlightsPreview.innerHTML = data.highlights.slice(0, 5).map((item, index) => `
            <li><span>${String(index + 1).padStart(2, "0")}</span><div><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.platform)} · ${escapeHtml(item.date)}</small></div></li>`).join("")
            || `<li class="preview-empty">Nenhum destaque reconhecido.</li>`;
        elements.sportsPreview.innerHTML = data.sports.slice(0, 6).map(item => `
            <li><span>${String(item.day).padStart(2, "0")} ${escapeHtml(data.monthShort)}</span><div><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.time)} · ${escapeHtml(item.channels.join(" · "))}</small></div></li>`).join("")
            || `<li class="preview-empty">Nenhum evento esportivo reconhecido.</li>`;

        elements.previewButton.disabled = blocking;
        elements.previewGuideButton.disabled = blocking;
        elements.applyButton.disabled = blocking;
        elements.downloadButton.disabled = blocking;
        elements.applyHelp.textContent = blocking
            ? "Corrija os erros indicados antes de gerar a edição."
            : "Ao publicar, o sistema mantém apenas a edição anterior e atualiza a Curadoria e o guia completo juntos.";
        elements.result.hidden = false;
        elements.result.scrollIntoView({ behavior: "smooth", block: "start" });
    }

    async function analyzeFile() {
        if (!selectedFile) return;
        resetStatus();
        elements.analyzeButton.disabled = true;
        setProgress("Lendo e organizando a planilha…");
        try {
            if (!window.XLSX) throw new Error("O leitor de Excel não foi carregado. Verifique a conexão e tente novamente.");
            const bytes = await selectedFile.arrayBuffer();
            const workbook = window.XLSX.read(bytes, { type: "array", cellDates: true, dense: false });
            const sheets = sheetsFromWorkbook(workbook);
            analysis = Core.convert(sheets, selectedFile.name);
            renderAnalysis(analysis);
        } catch (error) {
            setStatus(`<strong>Não foi possível analisar esta planilha.</strong><span>${escapeHtml(error.message || "Confirme se o arquivo está íntegro e tente novamente.")}</span>`, "error");
        } finally {
            setProgress("", false);
            elements.analyzeButton.disabled = !selectedFile;
        }
    }

    function previewEdition() {
        if (!analysis || analysis.blocking) return;
        try {
            localStorage.setItem("cineclaro_curadoria_preview", JSON.stringify(analysis.data));
            const previewWindow = window.open("about:blank", "_blank");
            if (!previewWindow) throw new Error("A abertura da prévia foi bloqueada pelo navegador.");
            previewWindow.name = `CINECLARO_PREVIEW:${JSON.stringify(analysis.data)}`;
            previewWindow.location.href = "curadoria.html?preview=1";
        } catch (error) {
            setStatus(`<strong>A prévia não pôde ser aberta.</strong><span>${escapeHtml(error.message || "Use o download do arquivo pronto como alternativa.")}</span>`, "error");
        }
    }

    function previewGuide() {
        if (!analysis || analysis.blocking) return;
        try {
            localStorage.setItem("cineclaro_guide_preview", JSON.stringify(analysis.guideData));
            const previewWindow = window.open("about:blank", "_blank");
            if (!previewWindow) throw new Error("A abertura da prévia foi bloqueada pelo navegador.");
            previewWindow.name = `CINECLARO_GUIDE_PREVIEW:${JSON.stringify(analysis.guideData)}`;
            previewWindow.location.href = "guia-curadoria.html?preview=1";
        } catch (error) {
            setStatus(`<strong>A prévia do guia não pôde ser aberta.</strong><span>${escapeHtml(error.message || "Use o download dos arquivos prontos como alternativa.")}</span>`, "error");
        }
    }

    function downloadFile(name, contents, type) {
        const blob = new Blob([contents], { type });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement("a");
        anchor.href = url;
        anchor.download = name;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function downloadEdition() {
        if (!analysis || analysis.blocking) return;
        downloadFile("curadoria-data.js", Core.serialize(analysis.data), "text/javascript;charset=utf-8");
        window.setTimeout(() => downloadFile("guia-curadoria-data.js", Core.serializeGuide(analysis.guideData), "text/javascript;charset=utf-8"), 180);
        setStatus(`<strong>Dois arquivos prontos foram gerados.</strong><span>Substitua <b>curadoria-data.js</b> e <b>guia-curadoria-data.js</b> na pasta do site.</span>`);
    }

    async function applyEdition() {
        if (!analysis || analysis.blocking) return;
        if (!window.confirm(`Publicar ${analysis.data.edition} na Curadoria e no guia completo?`)) return;
        resetStatus();
        elements.applyButton.disabled = true;
        elements.publishHomeButton.hidden = true;
        elements.publishProgress.hidden = false;
        let progress = 0;
        const updatePublishProgress = (value, label = "Atualizando a Curadoria…") => {
            progress = Math.max(progress, Math.min(100, value));
            elements.publishProgressLabel.textContent = label;
            elements.publishProgressValue.textContent = `${progress}%`;
            elements.publishProgressBar.style.width = `${progress}%`;
        };
        updatePublishProgress(4);
        const progressTimer = window.setInterval(() => {
            const increment = progress < 45 ? 7 : progress < 75 ? 4 : 1;
            updatePublishProgress(Math.min(92, progress + increment));
        }, 180);
        try {
            const response = await fetch("/api/admin/curadoria", {
                method: "POST",
                credentials: "same-origin",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    data: analysis.data,
                    guideData: analysis.guideData,
                    previousData: currentEdition,
                    previousGuideData: window.CURADORIA_GUIDE_DATA || null,
                }),
            });
            const result = await response.json().catch(() => ({}));
            if (response.status === 401) {
                sessionStorage.setItem(pendingPublishKey, JSON.stringify({
                    analysis,
                    fileName: selectedFile?.name || analysis.data.sourceFile || "planilha.xlsx",
                    fileSize: selectedFile?.size || 0,
                }));
                window.location.href = "admin.html?returnTo=importador-curadoria.html";
                return;
            }
            if (!response.ok) throw new Error(result.message || "Não foi possível publicar a edição.");
            window.clearInterval(progressTimer);
            updatePublishProgress(100, "Atualização concluída");
            sessionStorage.removeItem(pendingPublishKey);
            elements.publishHomeButton.hidden = false;
            setStatus(`<strong>${escapeHtml(result.edition)} foi publicada com sucesso.</strong><span>A Curadoria e o guia completo já estão atualizados.</span>`);
        } catch (error) {
            window.clearInterval(progressTimer);
            elements.publishProgress.hidden = true;
            elements.publishProgressBar.style.width = "0%";
            setStatus(`<strong>Não foi possível publicar a edição.</strong><span>${escapeHtml(error.message || "A edição atual foi preservada.")}</span>`, "error");
        } finally {
            elements.applyButton.disabled = Boolean(analysis?.blocking);
        }
    }

    function resetImport() {
        analysis = null;
        selectedFile = null;
        elements.fileInput.value = "";
        sessionStorage.removeItem(pendingPublishKey);
        elements.selectedFile.innerHTML = "";
        elements.analyzeButton.disabled = true;
        elements.result.hidden = true;
        setProgress("", false);
        elements.publishProgress.hidden = true;
        elements.publishProgressBar.style.width = "0%";
        elements.publishHomeButton.hidden = true;
        resetStatus();
        elements.fileInput.focus();
    }

    elements.chooseButton.addEventListener("click", () => elements.fileInput.click());
    elements.fileInput.addEventListener("change", () => selectFile(elements.fileInput.files?.[0]));
    elements.analyzeButton.addEventListener("click", analyzeFile);
    elements.resetButton.addEventListener("click", resetImport);
    elements.previewButton.addEventListener("click", previewEdition);
    elements.previewGuideButton.addEventListener("click", previewGuide);
    elements.downloadButton.addEventListener("click", downloadEdition);
    elements.applyButton.addEventListener("click", applyEdition);

    try {
        const pending = JSON.parse(sessionStorage.getItem(pendingPublishKey) || "null");
        if (pending?.analysis?.data && pending?.analysis?.guideData) {
            analysis = pending.analysis;
            selectedFile = { name: pending.fileName, size: pending.fileSize || 0 };
            elements.selectedFile.innerHTML = `<span class="selected-file-icon" aria-hidden="true">XLSX</span><span><strong>${escapeHtml(selectedFile.name)}</strong><small>análise recuperada · pronta para publicação</small></span>`;
            elements.analyzeButton.disabled = true;
            renderAnalysis(analysis);
            setStatus("<strong>Sua análise foi recuperada.</strong><span>A sessão foi renovada. Confirme novamente em “Publicar nova edição”.</span>", "warning");
        }
    } catch (_) {
        sessionStorage.removeItem(pendingPublishKey);
    }

    ["dragenter", "dragover"].forEach(type => elements.dropZone.addEventListener(type, event => {
        event.preventDefault();
        elements.dropZone.classList.add("dragging");
    }));
    ["dragleave", "drop"].forEach(type => elements.dropZone.addEventListener(type, event => {
        event.preventDefault();
        elements.dropZone.classList.remove("dragging");
    }));
    elements.dropZone.addEventListener("drop", event => selectFile(event.dataTransfer?.files?.[0]));
})();
