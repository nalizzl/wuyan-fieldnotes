export default {
    fetch(request, env) {
        const { pathname } = new URL(request.url);
        if (pathname === "/health" || pathname.startsWith("/api/")) {
            return env.VAULT.fetch(request);
        }
        if (["/pdf-core.bin", "/pdf-license.txt"].includes(pathname) && ["GET", "HEAD"].includes(request.method)) {
            return env.ASSETS.fetch(request).then(asset => {
                const response = new Response(asset.body, asset);
                response.headers.set("Access-Control-Allow-Origin", "*");
                return response;
            });
        }
        return new Response("Not found", { status: 404 });
    }
};
