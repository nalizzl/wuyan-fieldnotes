export default {
    async fetch(request, env) {
        const {pathname} = new URL(request.url);
        if (["/", "/index.html", "/intake.js", "/style.css", "/theme-init.js", "/favicon.svg"].includes(pathname) && ["GET", "HEAD"].includes(request.method)) {
            return env.ASSETS.fetch(request);
        }
        const info = request.method === "GET" && /^\/api\/drop\/drop_[a-f0-9]{36}$/.test(pathname);
        const upload = request.method === "POST" && /^\/api\/drop\/drop_[a-f0-9]{36}\/(upload|start|part|complete|abort)$/.test(pathname);
        if (!info && !upload) return new Response("Not found", {status:404});
        const headers = new Headers();
        for (const key of ["Content-Type","Content-Length","X-Drop-Session","X-File-Name","X-Sender-Name","CF-Connecting-IP"]) {
            if (request.headers.has(key)) headers.set(key,request.headers.get(key));
        }
        const response = await env.VAULT.fetch(new Request(request.url,{method:request.method,headers,body:upload ? request.body : undefined}));
        const data = await response.json();
        if (info) delete data.folderName;
        return Response.json(data,{status:response.status,headers:{"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
    }
};
