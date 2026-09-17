(function () {
    "use strict";
    const page = location.pathname === "/" ? "/index.html" : location.pathname;
    const payload = JSON.stringify({ page: page.slice(0, 120) });
    if (navigator.sendBeacon) {
        navigator.sendBeacon("/api/track", new Blob([payload], { type: "application/json" }));
        return;
    }
    fetch("/api/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: payload, keepalive: true, credentials: "same-origin" }).catch(function () {});
})();
