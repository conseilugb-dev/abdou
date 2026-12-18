/* Service worker : permet l'installation de l'application et son ouverture sans réseau.
 *  - les pages sont toujours demandées au réseau d'abord (le site reste à jour) ;
 *    la dernière version est gardée pour s'ouvrir hors ligne ;
 *  - les fichiers du site (/assets/…, icônes) sont gardés pour aller plus vite ;
 *  - tout ce qui vient d'un autre site (Supabase, polices…) n'est JAMAIS touché :
 *    les données ne sont donc jamais mises en cache ici.
 * Pour forcer une mise à jour du cache, change le numéro de VERSION. */
const VERSION = "mj-v1";
const SHELL = ["/", "/manifest.webmanifest", "/logo.png", "/favicon.png", "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(SHELL)).catch(() => undefined)
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Supabase, polices… : on ne touche à rien
  if (url.pathname === "/alarme.mp3") return; // sonnerie : lue directement par le navigateur (lecture audio par morceaux)

  // Pages : réseau d'abord, dernière version gardée en secours (hors ligne)
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put("/", copy));
          }
          return res;
        })
        .catch(() => caches.match("/").then((r) => r || Response.error()))
    );
    return;
  }

  // Fichiers du site : déjà en mémoire si possible, sinon réseau puis mémorisation
  event.respondWith(
    caches.match(req).then(
      (cached) =>
        cached ||
        fetch(req).then((res) => {
          if (res.ok && (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/"))) {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
          }
          return res;
        })
    )
  );
});