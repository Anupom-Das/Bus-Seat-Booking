// Shared Firebase initialization and readiness checks.
(function () {
  const cfg = window.CAMPUSRIDE_FIREBASE_CONFIG;
  if (!cfg || !cfg.apiKey || !cfg.databaseURL ||
      cfg.databaseURL.includes("PASTE_YOUR")) {
    window.CAMPUSRIDE_CONFIG_ERROR = "Firebase setup incomplete: add your Realtime Database URL in firebase-config.js.";
    return;
  }
  try {
    if (!firebase.apps.length) firebase.initializeApp(cfg);
    window.crAuth = firebase.auth();
    window.crDb = firebase.database();
    window.CAMPUSRIDE_FIREBASE_READY = true;
  } catch (err) {
    window.CAMPUSRIDE_CONFIG_ERROR = err.message || "Firebase initialization failed.";
  }
})();
