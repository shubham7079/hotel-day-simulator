const roomList = document.querySelector("#room-list");
const activityList = document.querySelector("#activity-list");
const guestDialog = document.querySelector("#guest-dialog");
const guestForm = document.querySelector("#guest-form");
const reportDialog = document.querySelector("#report-dialog");
const bookingDialog = document.querySelector("#booking-dialog");
const bookingForm = document.querySelector("#booking-form");
let mode = "check-in";
let toastTimer;

function initialOfflineState() {
  return { day: 1, currentHour: 9, rooms: [
    { roomNumber: "101", roomType: "standard", nightlyRate: 2500, status: "available", guest: null },
    { roomNumber: "102", roomType: "standard", nightlyRate: 2500, status: "available", guest: null },
    { roomNumber: "103", roomType: "standard", nightlyRate: 2500, status: "available", guest: null },
    { roomNumber: "201", roomType: "deluxe", nightlyRate: 4000, status: "available", guest: null },
    { roomNumber: "202", roomType: "deluxe", nightlyRate: 4000, status: "available", guest: null }
  ], guests: [], bookings: [], logs: [], revenueCollected: 0, guestsCheckedIn: 0, guestsCheckedOut: 0, nextGuestId: 1, nextBookingId: 1 };
}

let offlineState;
if (location.protocol === "file:") {
  try { offlineState = JSON.parse(localStorage.getItem("goodstay-state")) || initialOfflineState(); }
  catch { offlineState = initialOfflineState(); }
  offlineState.guests ||= [];
  offlineState.bookings ||= [];
  offlineState.logs ||= offlineState.activity || [];
  offlineState.rooms.forEach((room) => {
    room.roomNumber ||= String(room.number);
    room.roomType ||= ({ Single: "standard", Double: "deluxe", Suite: "deluxe" })[room.type] || "standard";
    room.nightlyRate ||= room.rate || (room.roomType === "standard" ? 2500 : 4000);
    room.status = ({ clean: "available", available: "available", occupied: "occupied", dirty: "dirty", maintenance: "maintenance" })[room.status] || (room.guest ? "occupied" : "available");
  });
  offlineState.currentHour ||= 9;
  offlineState.revenueCollected ||= offlineState.revenue || 0;
  offlineState.nextGuestId ||= offlineState.guests.length + 1;
  offlineState.nextBookingId ||= offlineState.bookings.length + 1;
}

function offlineTime() { return `${String(offlineState.currentHour).padStart(2, "0")}:00`; }
function offlineLog(message) { offlineState.logs.unshift({ time: offlineTime(), message }); }
function offlineSnapshot() {
  const rooms = offlineState.rooms.map((room) => ({ ...room,
    guestPhone: offlineState.guests.find((guest) => guest.guestId === room.guestId)?.phone || "" }));
  const occupied = rooms.filter((room) => room.status === "occupied").length;
  const bookings = offlineState.bookings.map((booking) => ({ ...booking, guestName: offlineState.guests.find((guest) => guest.guestId === booking.guestId)?.name || "Unknown guest" }));
  const guestHistory = bookings.map((booking) => ({ ...booking, name: booking.guestName, roomNumber: booking.assignedRoomNumber,
    rate: rooms.find((room) => room.roomType === booking.roomType)?.nightlyRate || 0, checkInDay: booking.day,
    checkInTime: booking.checkInHour === null ? "—" : `${String(booking.checkInHour).padStart(2, "0")}:00`,
    checkOutDay: booking.checkOutHour === null ? null : booking.day,
    checkOutTime: booking.checkOutHour === null ? null : `${String(booking.checkOutHour).padStart(2, "0")}:00`,
    nights: booking.totalAmount ? 1 : null, totalBill: booking.totalAmount,
    status: booking.status === "checked_in" ? "In house" : booking.status === "checked_out" ? "Checked out" : booking.status }));
  return { ...offlineState, rooms, bookings, guestHistory, activity: offlineState.logs,
    occupied, available: rooms.filter((room) => room.status === "available").length,
    dirty: rooms.filter((room) => room.status === "dirty").length,
    maintenance: rooms.filter((room) => room.status === "maintenance").length,
    revenue: offlineState.revenueCollected, occupancyPercent: Math.round(occupied / rooms.length * 100) };
}

function offlineGuest(name, phone) {
  let guest = offlineState.guests.find((item) => item.name.toLowerCase() === name.toLowerCase());
  if (!guest) { guest = { guestId: offlineState.nextGuestId++, name, phone: phone || "" }; offlineState.guests.push(guest); }
  else if (phone) guest.phone = phone;
  return guest;
}

function offlineApi(path, body = {}) {
  if (path === "state") return offlineSnapshot();
  if (path === "reset") offlineState = initialOfflineState();
  else if (path === "bookings") {
    const name = String(body.name || "").trim();
    if (!name) throw new Error("Enter a guest name.");
    if (offlineState.bookings.some((booking) => ["confirmed", "checked_in"].includes(booking.status) && booking.day === offlineState.day && offlineState.guests.find((guest) => guest.guestId === booking.guestId)?.name.toLowerCase() === name.toLowerCase())) throw new Error(`${name} already has an active booking or stay today.`);
    const roomType = body.roomType;
    if (!["standard", "deluxe"].includes(roomType)) throw new Error("Choose a standard or deluxe room.");
    const available = offlineState.rooms.filter((room) => room.status === "available" && room.roomType === roomType).length;
    const confirmed = offlineState.bookings.filter((booking) => booking.day === offlineState.day && booking.roomType === roomType && booking.status === "confirmed").length;
    if (available <= confirmed) throw new Error(`No unreserved available ${roomType} rooms. Booking declined to prevent overbooking.`);
    const guest = offlineGuest(name, body.phone);
    offlineState.bookings.unshift({ bookingId: offlineState.nextBookingId++, guestId: guest.guestId, roomType, assignedRoomNumber: null,
      status: "confirmed", checkInHour: null, checkOutHour: null, totalAmount: 0, day: offlineState.day });
    offlineLog(`${name} booked a ${roomType} room for day ${offlineState.day}.`);
  } else if (path === "check-in") {
    const name = String(body.name || "").trim();
    if (!name) throw new Error("Enter a guest name.");
    if (offlineState.rooms.some((room) => room.status === "occupied" && room.guest?.toLowerCase() === name.toLowerCase())) throw new Error(`${name} is already checked in.`);
    let booking;
    if (body.bookingId) {
      booking = offlineState.bookings.find((item) => item.bookingId === Number(body.bookingId) && item.status === "confirmed" && offlineState.guests.find((guest) => guest.guestId === item.guestId)?.name.toLowerCase() === name.toLowerCase());
      if (!booking || booking.day !== offlineState.day) throw new Error("The confirmed booking for this guest was not found for today.");
    } else booking = offlineState.bookings.find((item) => item.day === offlineState.day && item.status === "confirmed" && offlineState.guests.find((guest) => guest.guestId === item.guestId)?.name.toLowerCase() === name.toLowerCase());
    const roomType = booking?.roomType || body.roomType;
    if (!["standard", "deluxe"].includes(roomType)) throw new Error("Choose a standard or deluxe room type for this walk-in.");
    const availableRooms = offlineState.rooms.filter((item) => item.status === "available" && item.roomType === roomType);
    const reservedCount = offlineState.bookings.filter((item) => item.day === offlineState.day && item.roomType === roomType && item.status === "confirmed").length;
    const room = booking ? availableRooms[0] : availableRooms.length > reservedCount ? availableRooms[0] : null;
    if (!room) {
      if (booking) { booking.status = "turned_away"; booking.checkInHour = offlineState.currentHour; }
      else {
        const guest = offlineGuest(name, body.phone);
        offlineState.bookings.unshift({ bookingId: offlineState.nextBookingId++, guestId: guest.guestId, roomType, assignedRoomNumber: null,
          status: "turned_away", checkInHour: offlineState.currentHour, checkOutHour: null, totalAmount: 0, day: offlineState.day });
        offlineLog(`${name} was turned away: no available ${roomType} room.`);
      }
      const error = new Error(`No available ${roomType} room. The guest was turned away; no room was overbooked.`);
      error.state = offlineSnapshot();
      throw error;
    }
    const guest = offlineGuest(name, body.phone);
    if (!booking) { booking = { bookingId: offlineState.nextBookingId++, guestId: guest.guestId, roomType, assignedRoomNumber: null,
      status: "confirmed", checkInHour: null, checkOutHour: null, totalAmount: 0, day: offlineState.day }; offlineState.bookings.unshift(booking); }
    booking.status = "checked_in"; booking.assignedRoomNumber = room.roomNumber; booking.checkInHour = offlineState.currentHour;
    room.status = "occupied"; room.guest = name; room.guestId = guest.guestId;
    offlineState.guestsCheckedIn += 1;
    offlineLog(`${name} checked into ${roomType} room ${room.roomNumber}.`);
  } else if (path === "check-out") {
    const name = String(body.name || "").trim();
    const booking = offlineState.bookings.find((item) => item.status === "checked_in" && offlineState.guests.find((guest) => guest.guestId === item.guestId)?.name.toLowerCase() === name.toLowerCase());
    if (!booking) throw new Error(`${name || "Guest"} is not checked in.`);
    const room = offlineState.rooms.find((item) => item.roomNumber === booking.assignedRoomNumber);
    const nights = Math.max(1, offlineState.day - booking.day);
    booking.status = "checked_out"; booking.checkOutHour = offlineState.currentHour; booking.totalAmount = room.nightlyRate * nights;
    room.status = "dirty"; room.guest = null; room.guestId = null;
    offlineState.revenueCollected += booking.totalAmount; offlineState.guestsCheckedOut += 1;
    offlineLog(`${name} checked out. Bill: ₹${booking.totalAmount} for ${nights} night(s); room marked dirty.`);
  } else if (path === "cancel-booking") {
    const booking = offlineState.bookings.find((item) => item.bookingId === Number(body.bookingId) && item.status === "confirmed");
    if (!booking) throw new Error("Only a confirmed booking can be cancelled.");
    booking.status = "cancelled";
    offlineLog(`Booking ${booking.bookingId} cancelled.`);
  } else if (path === "clean-room") {
    const room = offlineState.rooms.find((item) => item.roomNumber === String(body.roomNumber));
    if (!room || room.status !== "dirty") throw new Error("Choose a dirty room to clean.");
    room.status = "available"; offlineLog(`Housekeeping cleaned room ${room.roomNumber}.`);
  } else if (path === "room-maintenance") {
    const room = offlineState.rooms.find((item) => item.roomNumber === String(body.roomNumber));
    if (!room || !["available", "maintenance"].includes(room.status)) throw new Error("Only an available or maintenance room can change status.");
    if (body.status === "maintenance") {
      const reserved = offlineState.bookings.filter((item) => item.roomType === room.roomType && item.day === offlineState.day && item.status === "confirmed").length;
      if (offlineState.rooms.filter((item) => item.roomType === room.roomType && item.status === "available").length <= reserved) throw new Error("A confirmed booking needs this room type.");
      room.status = "maintenance";
    } else room.status = "available";
    offlineLog(`Room ${room.roomNumber} status set to ${room.status}.`);
  } else if (path === "next-hour") {
    if (offlineState.currentHour >= 23) throw new Error("The hotel day has ended. Start a new day to continue.");
    offlineState.currentHour += 1; offlineLog(`Time advanced to ${offlineTime()}.`);
  } else if (path === "end-day") {
    const report = offlineSnapshot();
    offlineState.bookings.filter((item) => item.day === offlineState.day && item.status === "confirmed").forEach((item) => { item.status = "turned_away"; });
    offlineState.day += 1; offlineState.currentHour = 9; offlineState.guestsCheckedIn = 0; offlineState.guestsCheckedOut = 0; offlineState.revenueCollected = 0;
    offlineLog(`Day ${offlineState.day} opened.`);
    localStorage.setItem("goodstay-state", JSON.stringify(offlineState));
    return { report, state: offlineSnapshot() };
  } else throw new Error("Unknown action.");
  localStorage.setItem("goodstay-state", JSON.stringify(offlineState));
  return offlineSnapshot();
}

async function api(path, body) {
  if (location.protocol === "file:") return offlineApi(path, body);
  const response = await fetch(`/api/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) { const error = new Error(data.error || "Something went wrong."); error.state = data.state; throw error; }
  return data;
}

function render(state) {
  document.querySelector("#day-label").textContent = `DAY ${state.day}`;
  const clock = state.activity[0]?.time || "09:00";
  document.querySelector("#clock-label").textContent = clock;
  document.querySelector("#shift-time").textContent = `${clock} / 23:00`;
  const [hour, minute] = clock.split(":").map(Number);
  document.querySelector(".shift-progress i").style.width = `${Math.max(0, Math.min(100, ((hour * 60 + minute - 540) / 840) * 100))}%`;
  document.querySelector("#occupied-count").textContent = state.occupied;
  document.querySelector("#occupancy-percent").textContent = state.occupancyPercent;
  document.querySelector("#occupancy-meter").style.width = `${state.occupancyPercent}%`;
  document.querySelector("#revenue-count").textContent = `₹${(state.revenueCollected ?? state.revenue).toLocaleString("en-IN")}`;
  document.querySelector("#checkin-count").textContent = state.guestsCheckedIn;
  document.querySelector("#occupancy-note").textContent = state.available === 0 ? "The hotel is fully booked" : state.available === 5 ? "All rooms are ready for guests" : `${state.available} room${state.available === 1 ? "" : "s"} ready for guests`;
  document.querySelector("#available-summary").textContent = state.available;
  document.querySelector("#occupied-summary").textContent = state.occupied;
  document.querySelector("#dirty-summary").textContent = state.dirty || 0;
  document.querySelector("#maintenance-summary").textContent = state.maintenance || 0;
  document.querySelector("#room-heading-count").textContent = `${state.rooms.length} rooms`;
  document.querySelector("#nav-room-count").textContent = state.rooms.length;
  document.querySelector("#booking-count").textContent = (state.bookings || []).filter((item) => item.status === "confirmed").length;
  document.querySelector("#history-count").textContent = state.bookings?.length || 0;

  roomList.innerHTML = state.rooms.map((room) => `
    <article class="room-tile ${room.status}">
      <div class="tile-top"><span class="room-glyph">${room.roomType === "deluxe" ? "✦" : "▱"}</span><span class="room-status"><i></i>${room.status[0].toUpperCase()}${room.status.slice(1)}</span></div>
      <div class="tile-number">${escapeHtml(room.roomNumber)}</div>
      <div class="tile-bottom"><span>${escapeHtml(room.roomType[0].toUpperCase() + room.roomType.slice(1))} room</span><strong>${room.guest ? escapeHtml(room.guest) : room.status === "dirty" ? "Housekeeping needed" : `₹${room.nightlyRate.toLocaleString("en-IN")}<small> / night</small>`}</strong>${room.status === "dirty" ? `<button class="room-clean" data-room-number="${room.roomNumber}">Mark available</button>` : room.status === "available" || room.status === "maintenance" ? `<button class="room-maintenance" data-room-number="${room.roomNumber}" data-next-status="${room.status === "available" ? "maintenance" : "available"}">${room.status === "available" ? "Set maintenance" : "Restore room"}</button>` : ""}</div>
    </article>`).join("");
  document.querySelectorAll(".room-clean").forEach((button) => button.addEventListener("click", async () => {
    try { render(await api("clean-room", { roomNumber: button.dataset.roomNumber })); showToast(`Room ${button.dataset.roomNumber} is available.`); }
    catch (error) { showToast(error.message); }
  }));
  document.querySelectorAll(".room-maintenance").forEach((button) => button.addEventListener("click", async () => {
    try { render(await api("room-maintenance", { roomNumber: button.dataset.roomNumber, status: button.dataset.nextStatus })); showToast(`Room ${button.dataset.roomNumber} status updated.`); }
    catch (error) { showToast(error.message); }
  }));

  const logs = state.logs || state.activity || [];
  activityList.innerHTML = logs.slice(0, 5).map((item, index) => `
    <article class="activity-item"><span class="activity-marker ${index === 0 ? "latest" : ""}">${index === 0 ? "✦" : ""}</span><time>${item.time}</time><p>${escapeHtml(item.message)}</p></article>`).join("");
  if (!logs.length) activityList.innerHTML = `<div class="empty-activity">A quiet start to the day.<br>Updates will appear here.</div>`;

  const guests = state.rooms.filter((room) => room.status === "occupied");
  document.querySelector("#guest-count").textContent = `${guests.length} guest${guests.length === 1 ? "" : "s"}`;
  document.querySelector("#guest-list").innerHTML = guests.length
    ? guests.map((room) => `<div class="guest-row"><span class="guest-avatar">${escapeHtml(room.guest.slice(0, 1).toUpperCase())}</span><span class="guest-details"><strong>${escapeHtml(room.guest)}</strong><small>${escapeHtml(room.roomType)} room · ${room.roomNumber}${room.guestPhone ? ` · ${escapeHtml(room.guestPhone)}` : ""}</small></span><span class="guest-staying"><i></i> In house</span><button class="guest-checkout" data-checkout-name="${escapeHtml(room.guest)}">Check out</button></div>`).join("")
    : `<div class="guest-empty"><span>♙</span><strong>No guests just yet</strong><small>Check someone in to welcome your first guest.</small><button id="empty-check-in">＋ Check in a guest</button></div>`;
  renderGuestHistory(state.guestHistory || []);
  renderBookings(state.bookings || []);
  document.querySelector("#welcome-eyebrow").innerHTML = `${new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date()).toUpperCase()} <span>·</span> ${hour < 12 ? "GOOD MORNING" : hour < 18 ? "GOOD AFTERNOON" : "GOOD EVENING"}`;
  document.querySelector("#empty-check-in")?.addEventListener("click", () => openGuestDialog("check-in"));
  document.querySelectorAll(".guest-checkout").forEach((button) => button.addEventListener("click", async () => {
    const name = button.dataset.checkoutName;
    try { render(await api("check-out", { name })); showToast(`${name} has checked out.`); }
    catch (error) { showToast(error.message); }
  }));
}

function renderBookings(reservations) {
  const list = document.querySelector("#booking-list");
  list.innerHTML = reservations.length ? reservations.map((booking) => `
    <article class="booking-row"><span class="booking-icon">▧</span><span class="booking-guest"><strong>${escapeHtml(booking.guestName)}</strong><small>Day ${booking.day} · ${booking.assignedRoomNumber ? `Room ${booking.assignedRoomNumber}` : `${escapeHtml(booking.roomType)} room · assigned at check-in`}</small></span><span class="booking-status ${booking.status === "confirmed" ? "pending" : ""}">${escapeHtml(booking.status)}</span>${booking.status === "confirmed" && booking.day === Number(document.querySelector("#day-label").textContent.replace("DAY ", "")) ? `<button class="booking-checkin" data-booking-name="${escapeHtml(booking.guestName)}" data-booking-id="${booking.bookingId}">Check in</button><button class="booking-cancel" data-booking-id="${booking.bookingId}">Cancel</button>` : ""}</article>`).join("")
    : `<div class="booking-empty">No bookings yet. Create a booking to reserve a clean room for an arrival.</div>`;
  list.querySelectorAll(".booking-checkin").forEach((button) => button.addEventListener("click", async () => {
    try { render(await api("check-in", { name: button.dataset.bookingName, bookingId: button.dataset.bookingId })); showToast(`${button.dataset.bookingName} checked in to their reserved room.`); }
    catch (error) { showToast(error.message); }
  }));
  list.querySelectorAll(".booking-cancel").forEach((button) => button.addEventListener("click", async () => {
    try { render(await api("cancel-booking", { bookingId: button.dataset.bookingId })); showToast("Booking cancelled; the inventory is available again."); }
    catch (error) { showToast(error.message); }
  }));
}

function renderGuestHistory(records) {
  const query = document.querySelector("#history-search").value.trim().toLowerCase();
  const filtered = records.filter((record) => `${record.name} ${record.roomType} ${record.roomNumber} ${record.status}`.toLowerCase().includes(query));
  document.querySelector("#history-total").textContent = `${records.length} record${records.length === 1 ? "" : "s"}`;
  document.querySelector("#history-list").innerHTML = filtered.map((record) => `
    <tr><td><span class="history-guest"><i>${escapeHtml(record.name.slice(0, 1).toUpperCase())}</i><strong>${escapeHtml(record.name)}</strong></span></td>
    <td>${record.roomNumber ? `Room ${escapeHtml(record.roomNumber)}` : "Not assigned"}<small>${escapeHtml(record.roomType)} · ₹${Number(record.rate || 0).toLocaleString("en-IN")}/night</small></td>
    <td>Day ${record.checkInDay}<small>${record.checkInTime}</small></td>
    <td>${record.checkOutDay ? `Day ${record.checkOutDay}<small>${record.checkOutTime}</small>` : "—"}</td>
    <td>${!record.totalBill ? "—" : `₹${Number(record.totalBill).toLocaleString("en-IN")}<small>${record.nights || 1} night${record.nights === 1 ? "" : "s"}</small>`}</td>
    <td><span class="history-status ${record.status === "In house" ? "staying" : "departed"}"><i></i>${record.status}</span></td></tr>`).join("");
  const empty = document.querySelector("#history-empty");
  empty.hidden = filtered.length > 0;
  empty.textContent = records.length ? "No guest records match your search." : "Guest stays will appear here after check-in.";
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function showToast(message) {
  const toast = document.querySelector("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
}

function openGuestDialog(nextMode) {
  mode = nextMode;
  guestForm.reset();
  document.querySelector("#form-error").textContent = "";
  const checkIn = mode === "check-in";
  document.querySelector("#dialog-eyebrow").textContent = checkIn ? "WELCOME A GUEST" : "GUEST DEPARTURE";
  document.querySelector("#dialog-title").textContent = checkIn ? "Check in a guest" : "Check out a guest";
  document.querySelector("#dialog-help").textContent = checkIn ? "A confirmed booking is checked in first. Otherwise, this is a walk-in; an available room of the selected type is required." : "Enter the guest's name to calculate the bill and mark their room dirty for housekeeping.";
  document.querySelector("#guest-phone-label").hidden = !checkIn;
  document.querySelector("#guest-phone").hidden = !checkIn;
  document.querySelector("#room-type-label").hidden = !checkIn;
  document.querySelector("#room-type").hidden = !checkIn;
  document.querySelector("#dialog-submit").textContent = checkIn ? "Confirm check-in" : "Confirm check-out";
  guestDialog.showModal();
  document.querySelector("#guest-name").focus();
}

guestForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = document.querySelector("#guest-name").value.trim();
  const phone = document.querySelector("#guest-phone").value.trim();
  const roomType = document.querySelector("#room-type").value;
  try {
    const state = mode === "check-in" ? await api("check-in", { name, phone, roomType }) : await api("check-out", { name });
    render(state);
    guestDialog.close();
    showToast(mode === "check-in" ? `${name} has checked in.` : `${name} has checked out.`);
  } catch (error) { if (error.state) render(error.state); document.querySelector("#form-error").textContent = error.message; }
});

document.querySelector("#check-in-button").addEventListener("click", () => openGuestDialog("check-in"));
document.querySelector("#check-out-button").addEventListener("click", () => openGuestDialog("check-out"));
document.querySelector("#header-check-out-button").addEventListener("click", () => openGuestDialog("check-out"));
function openBookingDialog() {
  bookingForm.reset();
  document.querySelector("#booking-error").textContent = "";
  bookingDialog.showModal();
  document.querySelector("#booking-name").focus();
}
document.querySelector("#new-booking-button").addEventListener("click", openBookingDialog);
document.querySelector("#panel-booking-button").addEventListener("click", openBookingDialog);
document.querySelector("#booking-close").addEventListener("click", () => bookingDialog.close());
bookingDialog.addEventListener("click", (event) => { if (event.target === bookingDialog) bookingDialog.close(); });
bookingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = document.querySelector("#booking-name").value.trim();
  const phone = document.querySelector("#booking-phone").value.trim();
  const roomType = document.querySelector("#booking-type").value;
  try { render(await api("bookings", { name, phone, roomType })); bookingDialog.close(); showToast(`A ${roomType} room booking is confirmed for ${name}.`); }
  catch (error) { document.querySelector("#booking-error").textContent = error.message; }
});
document.querySelector("#history-search").addEventListener("input", () => api("state").then((state) => renderGuestHistory(state.guestHistory || [])));
document.querySelector("#guest-close").addEventListener("click", () => guestDialog.close());
guestDialog.addEventListener("click", (event) => { if (event.target === guestDialog) guestDialog.close(); });
document.querySelectorAll(".nav-item, [data-go]").forEach((button) => button.addEventListener("click", () => {
  const view = button.dataset.view || button.dataset.go;
  const section = { overview: "", rooms: "rooms-section", bookings: "bookings-section", guests: "guests-section", history: "history-section", activity: "activity-section" }[view];
  document.querySelectorAll(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.view === view));
  document.querySelector("#page-label").textContent = view[0].toUpperCase() + view.slice(1);
  document.querySelector("#welcome-title").innerHTML = view === "overview" ? "Your hotel, <em>at a glance.</em>" : `${view[0].toUpperCase()}${view.slice(1)}, <em>at a glance.</em>`;
  if (section) document.getElementById(section).scrollIntoView({ behavior: "smooth", block: "center" });
  else window.scrollTo({ top: 0, behavior: "smooth" });
}));

document.querySelector("#end-day-button").addEventListener("click", async () => {
  try {
    const { report, state } = await api("end-day", {});
    document.querySelector("#report-details").innerHTML = `
      <div class="report-line"><span>Guests checked in</span><strong>${report.guestsCheckedIn}</strong></div>
      <div class="report-line"><span>Guests checked out</span><strong>${report.guestsCheckedOut}</strong></div>
      <div class="report-line"><span>Rooms still occupied</span><strong>${report.occupied}</strong></div>
      <div class="report-line"><span>Revenue collected</span><strong>₹${(report.revenueCollected ?? report.revenue).toLocaleString("en-IN")}</strong></div>`;
    render(state);
    reportDialog.showModal();
  } catch (error) { showToast(error.message); }
});

document.querySelector("#new-day-button").addEventListener("click", () => reportDialog.close());
document.querySelector("#report-close").addEventListener("click", () => reportDialog.close());
reportDialog.addEventListener("click", (event) => { if (event.target === reportDialog) reportDialog.close(); });
document.querySelector("#reset-button").addEventListener("click", async () => {
  try { render(await api("reset", {})); showToast("The simulation has been reset."); }
  catch (error) { showToast(error.message); }
});

const advanceButton = document.createElement("button");
advanceButton.className = "advance-fab";
advanceButton.innerHTML = "◷ <span>Advance hour</span>";
advanceButton.addEventListener("click", async () => {
  try { render(await api("next-hour", {})); showToast(`Time moved forward to ${document.querySelector("#clock-label").textContent}.`); }
  catch (error) { showToast(error.message); }
});
document.querySelector(".top-actions").insertBefore(advanceButton, document.querySelector("#reset-button"));
api("state").then(render).catch((error) => showToast(error.message));

