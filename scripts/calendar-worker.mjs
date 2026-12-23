// Flutter uses a same-origin base URL and CanvasKit WebAssembly. Leave SIGGY's policy unchanged.
export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const response = await env.ASSETS.fetch(request);
    if (!path.startsWith("/calendario/")) return response;
    const result = new Response(response.body, response);
    result.headers.set("Cache-Control", "no-cache");
    if ((path === "/calendario/" || path === "/calendario/index.html") &&
        result.headers.get("Content-Type")?.includes("text/html")) {
      const policy = result.headers.get("Content-Security-Policy");
      if (policy) {
        result.headers.set("Content-Security-Policy", policy
          .replace("script-src 'self';", "script-src 'self' 'wasm-unsafe-eval';")
          .replace("base-uri 'none';", "base-uri 'self';"));
      }
    }
    return result;
  },
};
