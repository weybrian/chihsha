// 複製成 config.js，再填入已限制網域與 API 範圍的 Google Maps API 金鑰。
window.CHIHSHA_CONFIG = {
  googleMapsApiKey: "YOUR_RESTRICTED_GOOGLE_MAPS_API_KEY",
  // Firebase Web App 設定（服務尚未啟用前保持範例值）；這些是公開前端設定，不是管理員金鑰。
  firebase: {
    apiKey: "YOUR_FIREBASE_WEB_API_KEY",
    authDomain: "YOUR_FIREBASE_AUTH_DOMAIN",
    projectId: "YOUR_FIREBASE_PROJECT_ID",
    appId: "YOUR_FIREBASE_APP_ID",
  },
};
