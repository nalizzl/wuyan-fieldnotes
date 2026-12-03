export default {
    fetch(request, env) {
        const { pathname } = new URL(request.url);
        if (pathname === "/health" || pathname.startsWith("/api/")) {
            return env.VAULT.fetch(request);
        }
        return new Response("Not found", { status: 404 });
    }
};
