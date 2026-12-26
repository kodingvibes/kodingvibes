// Service Worker para KodingVibes PWA
// Solo se cachean recursos públicos (shell, estáticos e imágenes propias). Las
// páginas y la API nunca: dependen de la sesión y sobrevivirían al logout.

const CACHE_NAME = 'kodingvibes-v2';
const STATIC_CACHE_NAME = 'kodingvibes-static-v2';
const STATIC_CACHE_MAX_ENTRIES = 150;
const OFFLINE_URL = '/offline.html';

// Recursos del shell de la app que deben cachearse
const SHELL_URLS = [
  OFFLINE_URL,
  '/manifest.json',
  '/icon-192x192.png',
  '/icon-512x512.png'
];

// Instalación: cachear shell básico
self.addEventListener('install', (event) => {
  console.log('[SW] Instalando Service Worker...');
  
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('[SW] Cacheando shell de la app...');
        return cache.addAll(SHELL_URLS);
      })
      .then(() => {
        console.log('[SW] Shell cacheado exitosamente');
        return self.skipWaiting();
      })
      .catch((error) => {
        console.error('[SW] Error cacheando shell:', error);
      })
  );
});

// Activación: limpiar caches antiguos
self.addEventListener('activate', (event) => {
  console.log('[SW] Activando Service Worker...');
  
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames
            .filter((name) => {
              return name.startsWith('kodingvibes-') && 
                     name !== CACHE_NAME && 
                     name !== STATIC_CACHE_NAME;
            })
            .map((name) => {
              console.log('[SW] Eliminando cache antigua:', name);
              return caches.delete(name);
            })
        );
      })
      .then(() => {
        console.log('[SW] Service Worker activado');
        return self.clients.claim();
      })
  );
});

function putInStaticCache(request, response) {
  return caches.open(STATIC_CACHE_NAME)
    .then((cache) => cache.put(request, response)
      .then(() => cache.keys())
      .then((keys) => Promise.all(
        // keys() conserva el orden de inserción: se descartan los más antiguos
        keys.slice(0, Math.max(0, keys.length - STATIC_CACHE_MAX_ENTRIES))
          .map((key) => cache.delete(key))
      )))
    .catch(() => {});
}

function fetchAndCache(event) {
  return fetch(event.request).then((response) => {
    if (response && response.status === 200) {
      event.waitUntil(putInStaticCache(event.request, response.clone()));
    }
    return response;
  });
}

// Fetch: todo lo que no se intercepta aquí lo resuelve el navegador
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET') {
    return;
  }

  // Los fetch del Service Worker se rigen por connect-src de la CSP, que no
  // incluye los hosts de imágenes externas: interceptarlas las rompería.
  if (url.origin !== self.location.origin) {
    return;
  }

  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) {
    return;
  }

  // Páginas: siempre desde la red, con página offline como respaldo
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match(OFFLINE_URL).then((offline) => offline || Response.error()))
    );
    return;
  }

  // Estáticos de Next: el nombre lleva hash, así que nunca cambian (salvo en
  // desarrollo, donde los nombres se repiten)
  if (url.pathname.startsWith('/_next/static/')) {
    if (url.hostname === 'localhost') {
      return;
    }
    event.respondWith(
      caches.match(request).then((cached) => cached || fetchAndCache(event))
    );
    return;
  }

  // Resto de imágenes propias: network-first
  if (request.destination === 'image') {
    event.respondWith(
      fetchAndCache(event)
        .catch(() => caches.match(request).then((cached) => cached || Response.error()))
    );
  }
});

// Manejar mensajes desde la app
self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') {
    self.skipWaiting();
  }
});

// ============================================
// PUSH NOTIFICATIONS
// ============================================

// Manejar eventos push (notificaciones push recibidas)
self.addEventListener('push', (event) => {
  console.log('[SW] Push recibido:', event);

  let data;
  try {
    data = event.data?.json() || {};
  } catch {
    data = { title: 'KodingVibes', body: 'Tienes una nueva notificación' };
  }

  const title = data.title || 'KodingVibes';
  const options = {
    body: data.body || 'Nueva notificación',
    icon: '/icon-192x192.png',
    badge: '/icon-192x192.png',
    tag: data.tag || data.id || 'notification',
    requireInteraction: false,
    renotify: true,
    data: data.data || { url: '/' },
    actions: [
      {
        action: 'open',
        title: 'Ver',
        icon: '/icon-192x192.png'
      },
      {
        action: 'close',
        title: 'Cerrar'
      }
    ]
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

// Manejar clicks en las notificaciones
self.addEventListener('notificationclick', (event) => {
  console.log('[SW] Notificación clickeada:', event);
  
  event.notification.close();

  const notificationData = event.notification.data || {};
  const url = new URL(notificationData.url || '/', self.location.origin).href;

  if (event.action === 'close') {
    return;
  }

  // Siempre abrir la URL (ya sea click en "Ver" o en la notificación misma)
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        // Si ya hay una ventana abierta, enfocarla
        for (const client of clientList) {
          if (client.url === url && 'focus' in client) {
            return client.focus();
          }
        }
        // Si no hay ventana abierta, abrir una nueva
        if (clients.openWindow) {
          return clients.openWindow(url);
        }
      })
  );
});

// Manejar cierre de notificaciones
self.addEventListener('notificationclose', (event) => {
  console.log('[SW] Notificación cerrada:', event);
});

// Sincronización en background (para cuando vuelve la conexión)
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-push-subscriptions') {
    event.waitUntil(
      // Aquí podrías re-sincronizar suscripciones si es necesario
      Promise.resolve()
    );
  }
});
