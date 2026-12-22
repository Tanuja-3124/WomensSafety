const $ = id => document.getElementById(id);

let watchId = null;
let locationData = null;
let marker = null;
let circle = null;
let toastTimer;
let session = 0;
let contacts = [];
let currentUser = null;

// Notifications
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
const defaultView = [20.5937, 78.9629];

const map = L.map("map").setView(defaultView, 5);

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

      const { latitude, longitude, accuracy } =
        position.coords;

      const first = !marker;

      locationData = {
        lat: latitude,
        lng: longitude,
        time: position.timestamp
      };

      $("lat").textContent = latitude.toFixed(6);
      $("lng").textContent = longitude.toFixed(6);
      $("accuracy").textContent =
        Math.round(accuracy) + " m";

      $("status").textContent = "● Live";
      $("status").classList.add("active");
      $("share").disabled = false;

      const point = [latitude, longitude];

      if (!marker) {
        marker = L.marker(point, { icon: gpsIcon })
          .addTo(map)
          .bindPopup("Your location");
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

// Stop GPS tracking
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

  map.setView(defaultView, 5);
}

$("stop").onclick = () => {
  stopTracking();
  notify("GPS tracking stopped.");
};

// Share location or SOS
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
      await navigator.share({
        title: "SheSafe",
        text: message
      });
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

// Trusted contacts - account-specific browser storage
function contactStorageKey() {
  return "shesafe_contacts_" + currentUser.id;
}

function loadContacts() {
  contacts = [];

  if (!currentUser) {
    renderContacts();
    return;
  }

  try {
    const saved = JSON.parse(
      localStorage.getItem(contactStorageKey()) || "[]"
    );

    contacts = Array.isArray(saved) ? saved : [];
  } catch {
    contacts = [];
  }

  renderContacts();
}

function saveContacts() {
  if (!currentUser) {
    notify("Please log in first.");
    return false;
  }

  try {
    localStorage.setItem(
      contactStorageKey(),
      JSON.stringify(contacts)
    );

    return true;
  } catch {
    notify("Unable to save contacts.");
    return false;
  }
}

function renderContacts() {
  const container = $("contacts");
  container.replaceChildren();

  if (contacts.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-contacts";
    empty.textContent = "No trusted contacts added yet.";
    container.append(empty);
    return;
  }

  contacts.forEach((contact, index) => {
    const row = document.createElement("div");
    row.className = "contact";

    const header = document.createElement("div");
    header.className = "contact-header";

    const info = document.createElement("div");
    info.className = "contact-info";

    const name = document.createElement("strong");
    name.textContent = contact.name;

    const phone = document.createElement("small");
    phone.textContent = contact.phone;

    info.append(name, phone);

    const saved = document.createElement("span");
    saved.className = "saved-badge";
    saved.textContent = "✓ Saved";

    header.append(info, saved);

    const actions = document.createElement("div");
    actions.className = "contact-actions";

    const call = document.createElement("a");
    call.href = "tel:" + contact.phone;
    call.className = "call-btn";
    call.textContent = "☎ Call";

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-btn";
    remove.textContent = "Remove";

    remove.onclick = () => {
      if (!window.confirm("Remove " + contact.name + "?")) {
        return;
      }

      const previous = [...contacts];
      contacts.splice(index, 1);

      if (!saveContacts()) {
        contacts = previous;
        return;
      }

      renderContacts();
      $("contactNotice").textContent = "Contact removed.";
      notify("Contact removed.");
    };

    actions.append(call, remove);
    row.append(header, actions);
    container.append(row);
  });
}

$("contactForm").onsubmit = event => {
  event.preventDefault();

  if (!currentUser) {
    notify("Please log in first.");
    return;
  }

  const name = $("name").value.trim();
  const phone = $("phone").value.trim()
    .replace(/[\s()-]/g, "");

  if (!name || !/^\+?[0-9]{7,15}$/.test(phone)) {
    $("contactNotice").textContent =
      "Enter a valid name and phone number.";
    return;
  }

  if (contacts.some(contact => contact.phone === phone)) {
    $("contactNotice").textContent =
      "This phone number is already saved.";
    return;
  }

  contacts.push({ name, phone });

  if (!saveContacts()) {
    contacts.pop();
    return;
  }

  renderContacts();
  event.target.reset();

  $("contactNotice").textContent =
    "✓ " + name + " saved successfully.";

  notify("Trusted contact added!");
};

// Dashboard visibility
const dashboard = document.querySelector("main.container");
const authCard = $("authCard");

function showDashboard(user) {
  currentUser = user;

  authCard.style.display = "none";
  dashboard.style.display = "block";

  $("authNotice").textContent = "";
  $("authPassword").value = "";

  loadContacts();

  setTimeout(() => map.invalidateSize(), 100);
}

function showLogin() {
  currentUser = null;
  contacts = [];

  dashboard.style.display = "none";
  authCard.style.display = "block";

  $("contactNotice").textContent = "";
  $("authPassword").value = "";

  renderContacts();
}

showLogin();

// Supabase authentication
let authBusy = false;

async function authRequest(action) {
  if (authBusy) return;

  const notice = $("authNotice");
  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;

  authBusy = true;

  notice.textContent = action === "signup"
    ? "Creating account..."
    : "Logging in...";

  try {
    if (typeof supabaseClient === "undefined") {
      throw new Error("Supabase configuration not loaded.");
    }

    const result = action === "signup"
      ? await supabaseClient.auth.signUp({
          email,
          password
        })
      : await supabaseClient.auth.signInWithPassword({
          email,
          password
        });

    if (result.error) {
      throw result.error;
    }

    if (result.data.session && result.data.user) {
      showDashboard(result.data.user);
      notify("Authentication successful!");
    } else if (action === "signup") {
      notice.textContent =
        "Check your email to confirm your account.";
    } else {
      notice.textContent = "Login failed. Please try again.";
    }

  } catch (error) {
    notice.textContent = "Error: " + error.message;
  } finally {
    authBusy = false;
  }
}

$("authForm").addEventListener("submit", event => {
  event.preventDefault();
  authRequest("login");
});

$("signup").addEventListener("click", event => {
  event.preventDefault();

  if (!$("authForm").reportValidity()) return;

  authRequest("signup");
});

// Restore existing login session
async function restoreSession() {
  try {
    const { data, error } =
      await supabaseClient.auth.getSession();

    if (error) throw error;

    if (data.session && data.session.user) {
      showDashboard(data.session.user);
    } else {
      showLogin();
    }

  } catch (error) {
    showLogin();
    $("authNotice").textContent =
      "Unable to restore session: " + error.message;
  }
}

restoreSession();

// Logout
$("logoutBtn").onclick = async () => {
  try {
    const { error } = await supabaseClient.auth.signOut();

    if (error) throw error;

    stopTracking();
    showLogin();

    $("authNotice").textContent = "Logged out successfully.";
    window.scrollTo(0, 0);

  } catch (error) {
    notify("Logout failed: " + error.message);
  }
};
