const $ = id => document.getElementById(id);

let watchId = null;
let locationData = null;
let marker = null;
let circle = null;
let toastTimer;
let session = 0;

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

      const { latitude, longitude, accuracy } = position.coords;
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

// Share location or SOS message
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

// Trusted contacts
let contacts = [];

async function loadContacts() {
  const { data: { user }, error: userError } =
    await supabaseClient.auth.getUser();

  if (userError || !user) {
    contacts = [];
    renderContacts();
    return;
  }

  const { data, error } = await supabaseClient
    .from("trusted_contacts")
    .select("id, name, phone")
    .eq("user_id", user.id);

  if (error) {
    $("contactNotice").textContent = error.message;
    return;
  }

  contacts = data || [];
  renderContacts();
}

function renderContacts() {
  const container = $("contacts");
  container.replaceChildren();

  if (!contacts.length) {
    const empty = document.createElement("p");
    empty.className = "empty-contacts";
    empty.textContent = "No trusted contacts added yet.";
    container.append(empty);
    return;
  }

  contacts.forEach(contact => {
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

    remove.onclick = async () => {
      if (!window.confirm("Remove " + contact.name + "?")) return;

      const { error } = await supabaseClient
        .from("trusted_contacts")
        .delete()
        .eq("id", contact.id);

      if (error) {
        $("contactNotice").textContent = error.message;
        return;
      }

      await loadContacts();
      $("contactNotice").textContent = "Contact removed.";
    };

    actions.append(call, remove);
    row.append(header, actions);
    container.append(row);
  });
}

$("contactForm").onsubmit = async event => {
  event.preventDefault();

  const name = $("name").value.trim();
  const phone = $("phone").value.trim().replace(/[\s()-]/g, "");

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

  const { data: { user }, error: userError } =
    await supabaseClient.auth.getUser();

  if (userError || !user) {
    $("contactNotice").textContent = "Please log in again.";
    return;
  }

  const { error } = await supabaseClient
    .from("trusted_contacts")
    .insert({ user_id: user.id, name, phone });

  if (error) {
    $("contactNotice").textContent = error.message;
    return;
  }

  event.target.reset();
  await loadContacts();
  $("contactNotice").textContent = "Contact saved.";
  notify("Trusted contact added!");
};

renderContacts();
// Supabase authentication

async function authRequest(action) {
  const notice = $("authNotice");
  const email = $("authEmail").value.trim();
  const password = $("authPassword").value;

  notice.textContent = action === "signup"
    ? "Creating account..."
    : "Logging in...";

  try {
    if (typeof supabaseClient === "undefined") {
      throw new Error("Supabase configuration not loaded.");
    }

    const request = action === "signup"
      ? supabaseClient.auth.signUp({ email, password })
      : supabaseClient.auth.signInWithPassword({
          email,
          password
        });

    const result = await Promise.race([
      request,
      new Promise((_, reject) =>
        setTimeout(() => reject(
          new Error("Connection timed out. Check Supabase.")
        ), 15000)
      )
    ]);

    if (result.error) {
      throw result.error;
    }
if (result.data.session) {
    authCard.style.display = "none";
    dashboard.style.display = "block";
  loadContacts();
}
    notice.textContent =
      action === "signup" && !result.data.session
        ? "Check your email to confirm your account."
        : "Authentication successful!";

  } catch (error) {
    notice.textContent = "Error: " + error.message;
  }
}

$("authForm").addEventListener("submit", event => {
  event.preventDefault();
  authRequest("login");
});

$("signup").addEventListener("click", () => {
  if (!$("authForm").reportValidity()) return;
  authRequest("signup");
});
// Restore the dashboard if already logged in
supabaseClient.auth.getSession().then(({ data, error }) => {
  if (!error && data.session) {
    authCard.style.display = "none";
    dashboard.style.display = "block";
    loadContacts();
  }
});
// Logout
$("logoutBtn").onclick = async () => {
  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    notify("Logout failed. Try again.");
    return;
  }

  stopTracking();
  window.location.reload();
};
