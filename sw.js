// Service Worker para PWA e notificações no dispositivo (Android/Desktop)
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Network-first padrão do navegador (não interfere no Firebase/Firestore)
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const taskId = event.notification.data?.taskId || "";
  const targetUrl = taskId
    ? `./home.html?task=${encodeURIComponent(taskId)}`
    : "./home.html";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes("home.html") && "focus" in client) {
            if (taskId) {
              client.postMessage({ type: "OPEN_TASK", taskId });
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );
});
