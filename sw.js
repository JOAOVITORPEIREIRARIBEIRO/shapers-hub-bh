// Service Worker mínimo para habilitar instalação como PWA no dispositivo
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Network-first padrão do navegador (não interfere no Firebase/Firestore)
});
