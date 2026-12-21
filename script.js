const $ = id => document.getElementById(id);

let watchId = null;
let locationData = null;
let marker = null;
let circle = null;
let toastTimer;
let session = 0;

function notify(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $("toast").classList.remove("show");
  }, 3500);
}

// Live clock
function updateClock() {
  $("clock").textContent = new Date().toLocaleString();
}
updateClock();
setInterval(updateClock, 1000);

// Theme switch
function setTheme(light) {
  document.body.classList.toggle("light", light);
  $("theme").textContent = light ? "☾" : "☀";
  $("theme").setAttribute("aria-pressed", String(light));
  try {
    localStorage.setItem("theme", light ? "light" : "dark");
  } catch {}
}

try {
  setTheme(localStorage.getItem("theme") === "light");
} catch {}

$("theme").onclick = () => {
  setTheme(!document.body.classList.contains("light"));
};

// Interactive map
const map = L.map("map").setView([20.5937, 78.9629], 5);

L.tileLayer(
  "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap contributors"
  }
).addTo(map);

const gpsIcon = L.divIcon({
  className: "gps-marker",
  iconSize: [20, 20],
  iconAnchor: [10, 10]
});

// Start GPS tracking
$("start").onclick = () => {
  if (!navigator.geolocation) {
    notify("Geolocation is not supported.");
    return;
  }

  if (watchId !== null) return;

  const activeSession = ++session;
  $("status").textContent = "● Connecting";
  $("start").disabled = true;
  $("stop").disabled = false;

  watchId = navigator.geolocation.watchPosition(
    position => {
      if (activeSession !== session) return;

      const {latitude, longitude, accuracy} = position.coords;
      const first = !marker;

      locationData = {
        lat: latitude,
        lng: longitude,
        time: position.timestamp
      };

      $("lat").textContent = latitude.toFixed(6);
      $("lng").textContent = longitude.toFixed(6);
      $("accuracy").textContent = Math.round(accuracy) + " m";
      $("status").textContent = "● Live";
      $("status").classList.add("active");
      $("share").disabled = false;

      const point = [latitude, longitude];

      if (!marker) {
        marker = L.marker(point, {icon: gpsIcon})
          .addTo(map).bindPopup("Your location");
      } else {
        marker.setLatLng(point);
      }

      if (!circle) {
        circle = L.circle(point, {
          radius: accuracy,
          color: "#8545ff",
          fillColor: "#b86cff",
          fillOpacity: 0.18
        }).addTo(map);
      } else {
        circle.setLatLng(point).setRadius(accuracy);
      }

      if (first) {
        map.setView(point, 16);
        notify("GPS tracking activated!");
      } else {
        map.panTo(point);
      }
    },
    error => {
      if (activeSession !== session) return;
      if (error.code === 1) {
        stopTracking();
        notify("Please allow location permission.");
      } else {
        locationData = null;
        $("share").disabled = true;
        $("status").textContent = "● GPS unavailable";
        $("status").classList.remove("active");
        $("lat").textContent = "—";
        $("lng").textContent = "—";
        $("accuracy").textContent = "—";
        if (marker) map.removeLayer(marker);
        if (circle) map.removeLayer(circle);
        marker = circle = null;
        notify("Waiting for a fresh GPS signal.");
      }
    },
    {
      enableHighAccuracy: true,
      timeout: 20000,
      maximumAge: 0
    }
  );
};

// Stop tracking
function stopTracking() {
  session++;
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
  }

  watchId = null;
  locationData = null;

  if (marker) map.removeLayer(marker);
  if (circle) map.removeLayer(circle);
  marker = circle = null;

  $("status").textContent = "● Offline";
  $("status").classList.remove("active");
  $("start").disabled = false;
  $("stop").disabled = true;
  $("share").disabled = true;
  $("lat").textContent = "—";
  $("lng").textContent = "—";
  $("accuracy").textContent = "—";

  map.setView([20.5937, 78.9629], 5);
}

$("stop").onclick = () => {
  stopTracking();
  notify("GPS tracking stopped.");
};

// Share a location snapshot
async function shareLocation(sos = false) {
  const fresh = locationData &&
    Date.now() - locationData.time < 60000;

  if (!fresh && !sos) {
    notify("Start GPS and wait for a fresh location.");
    return;
  }

  let message = sos
    ? "SOS! I need help. Please contact me."
    : "Here is my current location.";

  if (fresh) {
    message += "\nhttps://www.google.com/maps?q=" +
      locationData.lat + "," + locationData.lng;
  } else {
    message += "\nMy location is currently unavailable.";
  }

  try {
    if (navigator.share) {
      await navigator.share({title: "SheSafe", text: message});
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(message);
      notify("Copied! Send to a trusted contact.");
    } else {
      window.prompt("Copy this message:", message);
    }
  } catch (error) {
    if (error.name !== "AbortError") {
      window.prompt("Copy this message:", message);
    }
  }
}

$("share").onclick = () => shareLocation();

// SOS options
$("sos").onclick = () => $("sosDialog").showModal();
$("close").onclick = () => $("sosDialog").close();

$("sosShare").onclick = () => {
  $("sosDialog").close();
  shareLocation(true);
};

// Trusted contacts stored on this device
let contacts = [];
try {
  contacts = JSON.parse(localStorage.getItem("contacts") || "[]");
  if (!Array.isArray(contacts)) contacts = [];
} catch {
  contacts = [];
}

function saveContacts() {
  try {
    localStorage.setItem("contacts", JSON.stringify(contacts));
  } catch {
    notify("Browser storage unavailable.");
  }
}

function renderContacts() {
  $("contacts").replaceChildren();

  contacts.forEach((contact, index) => {
    const row = document.createElement("div");
    row.className = "contact";

    const info = document.createElement("span");
    info.textContent = contact.name + " · " + contact.phone;

    const call = document.createElement("a");
    call.href = "tel:" + contact.phone;
    call.textContent = "Call";

    const remove = document.createElement("button");
    remove.textContent = "×";
    remove.setAttribute("aria-label", "Remove contact");
    remove.onclick = () => {
      contacts.splice(index, 1);
      saveContacts();
      renderContacts();
    };

    row.append(info, call, remove);
    $("contacts").append(row);
  });
}

$("contactForm").onsubmit = event => {
  event.preventDefault();

  const name = $("name").value.trim();
  const phone = $("phone").value.trim().replace(/[\s()-]/g, "");

  if (!name || !/^\+?[0-9]{7,15}$/.test(phone)) {
    notify("Enter a valid name and phone number.");
    return;
  }

  contacts.push({name, phone});
  saveContacts();
  renderContacts();
  event.target.reset();
  notify("Trusted contact added!");
};

renderContacts();
