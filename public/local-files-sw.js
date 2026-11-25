/* Serves only the user's own durable uploads; never caches app pages or API calls. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith("/_siggy/files/")) return;
  event.respondWith(new Promise(resolve => {
    const open = indexedDB.open("siggy-durable-workspace", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("records");
    open.onerror = () => resolve(new Response("No se pudo recuperar el archivo.", { status: 503 }));
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction("records", "readonly");
      const parts = url.pathname.split("/");
      const request = tx.objectStore("records").get(`${parts[3]}|file:${parts[4]}`);
      request.onsuccess = () => {
        const record = request.result;
        const type = record?.file?.type || "application/octet-stream";
        const safeInline = /^(application\/pdf|image\/(png|jpeg|gif|webp)|text\/plain)$/.test(type);
        resolve(record?.file ? new Response(record.file, { headers: {
          "Content-Type": type,
          "Content-Disposition": safeInline ? "inline" : "attachment",
          "Content-Security-Policy": "sandbox; default-src 'none'; frame-ancestors 'self'",
          "Referrer-Policy": "no-referrer",
          "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store",
        } }) : new Response("Archivo no disponible en este navegador.", { status: 404 }));
      };
      request.onerror = () => resolve(new Response("No se pudo leer el archivo.", { status: 500 }));
      tx.oncomplete = () => db.close();
    };
  }));
});
