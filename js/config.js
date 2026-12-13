// Firebase web config. These values are public by design (every Firebase web app ships them);
// what protects the data is Google sign-in + the rules in database.rules.json.
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBIuecLaaz-fgDHL4d6ZjavZOzMbHam2lY",
  authDomain: "unfortunately-8bbc7.firebaseapp.com",
  databaseURL: "https://unfortunately-8bbc7-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "unfortunately-8bbc7",
  storageBucket: "unfortunately-8bbc7.firebasestorage.app",
  messagingSenderId: "309007298935",
  appId: "1:309007298935:web:ab95b3909c5553def83172"
};

// Group members: short name + badge colour. `light` = badge needs dark text.
export const USERS = [
  { name: "AK",  color: "#e74c3c" },
  { name: "KD",  color: "#e67e22" },
  { name: "MA",  color: "#2ecc71" },
  { name: "AKK", color: "#9b59b6" },
  { name: "HAC", color: "#f1c40f", light: true },
  { name: "KBE", color: "#95a5a6", light: true },
  { name: "BB",  color: "#3498db" },
  { name: "ÖÖ",  color: "#8d6e63" }
];

// `key` is the database path used for each city's photo; `country`/`region` pick its public holidays;
// `cam` is the live camera: a YouTube live video (shown in a pop-up) or a link (opens in a new tab). (kept from the old site so existing photos still load).
const commons = file => `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=800`;
export const CITIES = [
  { key: "Istanbul",  country: "TR", region: null,    name: "İstanbul",  tz: "Europe/Istanbul",     lat: 41.0082, lon: 28.9784,   img: commons("Bosphorus skyline 1.jpg"), cam: { type: "link", url: "https://www.skylinewebcams.com/en/webcam/turkey/marmara/istanbul/golden-horn.html", label: "Haliç (SkylineWebcams)" } },
  { key: "Ankara",    country: "TR", region: null,    name: "Ankara",    tz: "Europe/Istanbul",     lat: 39.9334, lon: 32.8597,   img: commons("Anıtkabir, Ankara, Turquía, 2024-10-03, DD 25.jpg"), cam: { type: "youtube", id: "hVnfzq7iV9g", label: "🐱 Ankara kedileri · Pursaklar" } },
  { key: "Munich",    country: "DE", region: "DE-BY", name: "Münih",     tz: "Europe/Berlin",       lat: 48.1351, lon: 11.5820,   img: commons("Frauenkirche and Neues Rathaus Munich March 2013.JPG"), cam: { type: "youtube", id: "VAS9A0LRGHA", label: "Marienplatz" } },
  { key: "Boston",    country: "US", region: "US-MA", name: "Boston",    tz: "America/New_York",    lat: 42.3601, lon: -71.0589,  img: commons("Boston USA Skyline (cropped).jpg"), cam: { type: "youtube", id: "BC5PHegM-HM", label: "Zakim Köprüsü · Museum of Science" } },
  { key: "Leipzig",   country: "DE", region: "DE-SN", name: "Leipzig",   tz: "Europe/Berlin",       lat: 51.3397, lon: 12.3731,   img: commons("Leipzig Augustusplatz.jpg"), cam: { type: "link", url: "https://www.skylinewebcams.com/en/webcam/deutschland/sassonia/leipzig/panorama.html", label: "Leipzig panoraması (SkylineWebcams)" } },
  { key: "Tucson",    country: "US", region: "US-AZ", name: "Tucson",    tz: "America/Phoenix",     lat: 32.2226, lon: -110.9747, img: commons("Tucson skyline.JPG"), cam: { type: "youtube", id: "XiP2ZZohPIc", label: "University of Arizona · Catalina Dağları" } },
  { key: "San Diego", country: "US", region: "US-CA", name: "San Diego", tz: "America/Los_Angeles", lat: 32.7157, lon: -117.1611, img: commons("San Diego downtown skyline.jpg"), cam: { type: "youtube", id: "edz0ux7JClE", label: "Şehir merkezi, körfez ve okyanus" } }
];
