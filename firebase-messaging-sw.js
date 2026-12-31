/* Ninthism · the service worker that receives reminders while the app is closed.
   It runs at its own scope (/firebase-cloud-messaging-push-scope), so it does not
   touch the app's own sw.js. It reads the same settings file as the app. */
importScripts('/firebase-config.js');

self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

var CFG = self.NINTHISM_FIREBASE;
if (CFG && CFG.apiKey && CFG.projectId && CFG.messagingSenderId && CFG.appId) {
  importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');
  firebase.initializeApp(CFG);
  var messaging = firebase.messaging();
  messaging.onBackgroundMessage(function (payload) {
    var n = payload.notification || {};
    var d = payload.data || {};
    self.registration.showNotification(n.title || d.title || 'Ninthism', {
      body: n.body || d.body || '',
      tag: d.reminderId || undefined,
      data: { url: d.url || '/' },
      icon: d.icon || undefined
    });
  });
}

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      if (list[i].url.indexOf('/ninthism') >= 0) return list[i].focus();
    }
    return clients.openWindow('/ninthism/');
  }));
});
