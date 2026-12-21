const $ = (id) => document.getElementById(id);

let watchId = null;
let currentLocation = null;
let marker = null;
let accuracyCircle = null;

// Initialize the map
const map = L.map("map").setView([20.5937, 78.9629], 5);

// OpenStreetMap tiles
L.tileLayer(
  "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
  {
    attribution: "&copy; OpenStreetMap contributors"
  }
).addTo(map);

// Start GPS tracking
function startTracking() {
  if (!navigator.geolocation) {
    $("message").textContent =
      "Geolocation is not supported.";
    return;
  }

  if (watchId !== null) return;

  $("status").textContent = "Requesting permission...";
  $("startBtn").disabled = true;
  $("stopBtn").disabled = false;
  $("message").textContent = "";

  watchId = navigator.geolocation.watchPosition(
    updateLocation,
    locationError,
    {
      enableHighAccuracy: true,
      timeout: 20000,
      maximumAge: 0
    }
  );
}

// Update location on the map
function updateLocation(position) {
  const lat = position.coords.latitude;
  const lng = position.coords.longitude;
  const accuracy = position.coords.accuracy;

  const firstFix = currentLocation === null;

  currentLocation = {
    lat,
    lng,
    time: Date.now()
  };

  $("latitude").textContent = lat.toFixed(6);
  $("longitude").textContent = lng.toFixed(6);
  $("accuracy").textContent =
    Math.round(accuracy) + " meters";

  $("status").textContent = "Tracking Active";
  $("message").textContent = "GPS location updated.";
  $("shareBtn").disabled = false;

  const point = [lat, lng];

  if (!marker) {
    marker = L.marker(point)
      .addTo(map)
      .bindPopup("Your current location");
  } else {
    marker.setLatLng(point);
  }

  if (!accuracyCircle) {
    accuracyCircle = L.circle(point, {
      radius: accuracy
    }).addTo(map);
  } else {
    accuracyCircle.setLatLng(point);
    accuracyCircle.setRadius(accuracy);
  }

  if (firstFix) {
    map.setView(point, 16);
    marker.openPopup();
  } else {
    map.panTo(point);
  }
}

// Handle GPS errors
function locationError(error) {
  if (error.code === 1) {
    stopTracking();
    $("message").textContent =
      "Location permission denied. Enable location access.";
  } else {
    $("status").textContent = "GPS signal unavailable";
    $("shareBtn").disabled = true;
    currentLocation = null;

    $("message").textContent =
      "Unable to get a fresh location. Waiting for GPS.";
  }
}

// Stop GPS tracking
function stopTracking() {
  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
    watchId = null;
  }

  currentLocation = null;

  $("status").textContent = "Inactive";
  $("startBtn").disabled = false;
  $("stopBtn").disabled = true;
  $("shareBtn").disabled = true;

  $("latitude").textContent = "--";
  $("longitude").textContent = "--";
  $("accuracy").textContent = "--";

  $("message").textContent = "Tracking stopped.";

  if (marker) {
    map.removeLayer(marker);
    marker = null;
  }

  if (accuracyCircle) {
    map.removeLayer(accuracyCircle);
    accuracyCircle = null;
  }
}

// Generate location link
function getLocationLink() {
  if (!currentLocation) return null;

  if (Date.now() - currentLocation.time > 60000) {
    return null;
  }

  return "https://www.google.com/maps?q=" +
    currentLocation.lat + "," + currentLocation.lng;
}

// Share location with trusted contacts
async function shareLocation(emergency = false) {
  const link = getLocationLink();

  if (!link) {
    $("message").textContent =
      "Start tracking and wait for a fresh GPS location.";
    return;
  }

  const message = emergency
    ? "SOS! I need help. My current location: " + link
    : "My current location: " + link;

  try {
    if (navigator.share) {
      await navigator.share({
        title: "Safety Location",
        text: message
      });
    } else if (navigator.clipboard) {
      await navigator.clipboard.writeText(message);
      $("message").textContent =
        "Location copied. Send it to a trusted contact.";
    } else {
      window.prompt("Copy this location message:", message);
    }
  } catch (error) {
    if (error.name !== "AbortError") {
      window.prompt("Copy this location message:", message);
    }
  }
}

// SOS emergency assistance
function emergencySOS() {
  const choice = confirm(
    "Do you want to call India's emergency number 112?"
  );

  if (choice) {
    window.location.href = "tel:112";
  }
}

// Event listeners
$("startBtn").addEventListener("click", startTracking);
$("stopBtn").addEventListener("click", stopTracking);

$("shareBtn").addEventListener("click", () => {
  shareLocation(false);
});

$("sosBtn").addEventListener("click", emergencySOS);
