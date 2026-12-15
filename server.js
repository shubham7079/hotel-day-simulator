const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");

class Room {
  constructor(roomNumber, roomType, nightlyRate) {
    this.roomNumber = String(roomNumber);
    this.roomType = roomType;
    this.nightlyRate = nightlyRate;
    this.status = "available";
    this.guestId = null;
  }
}

class Guest {
  constructor(guestId, name, phone = "") {
    this.guestId = guestId;
    this.name = name;
    this.phone = phone;
  }
}

class Booking {
  constructor(bookingId, guestId, roomType, day) {
    this.bookingId = bookingId;
    this.guestId = guestId;
    this.roomType = roomType;
    this.assignedRoomNumber = null;
    this.status = "confirmed";
    this.checkInHour = null;
    this.checkOutHour = null;
    this.totalAmount = 0;
    this.day = day;
  }
}

class Hotel {
  constructor() {
    this.day = 1;
    this.currentHour = 9;
    this.rooms = [
      new Room("101", "standard", 2500), new Room("102", "standard", 2500), new Room("103", "standard", 2500),
      new Room("201", "deluxe", 4000), new Room("202", "deluxe", 4000)
    ];
    this.guests = [];
    this.bookings = [];
    this.logs = [];
    this.revenueCollected = 0;
    this.guestsCheckedIn = 0;
    this.guestsCheckedOut = 0;
    this.nextGuestId = 1;
    this.nextBookingId = 1;
    this.log("Hotel opened for the day.");
  }

  time() { return `${String(this.currentHour).padStart(2, "0")}:00`; }
  log(message) { this.logs.unshift({ time: this.time(), message }); }

  findOrCreateGuest(name, phone = "") {
    let guest = this.guests.find((item) => item.name.toLowerCase() === name.toLowerCase());
    if (!guest) {
      guest = new Guest(this.nextGuestId++, name, phone);
      this.guests.push(guest);
    } else if (phone) guest.phone = phone;
    return guest;
  }

  bookingsFor(roomType) {
    return this.bookings.filter((booking) => booking.day === this.day && booking.roomType === roomType && booking.status === "confirmed").length;
  }

  availableRooms(roomType) {
    return this.rooms.filter((room) => room.status === "available" && room.roomType === roomType);
  }

  snapshot() {
    const rooms = this.rooms.map((room) => {
      const guest = this.guests.find((item) => item.guestId === room.guestId);
      return { ...room, guest: guest?.name || null, guestPhone: guest?.phone || "" };
    });
    const bookings = this.bookings.map((booking) => ({ ...booking,
      guestName: this.guests.find((guest) => guest.guestId === booking.guestId)?.name || "Unknown guest",
      guestPhone: this.guests.find((guest) => guest.guestId === booking.guestId)?.phone || "" }));
    const occupied = rooms.filter((room) => room.status === "occupied").length;
    return {
      day: this.day, currentHour: this.currentHour, rooms, guests: this.guests, bookings, logs: this.logs,
      activity: this.logs,
      guestsCheckedIn: this.guestsCheckedIn, guestsCheckedOut: this.guestsCheckedOut,
      revenueCollected: this.revenueCollected, revenue: this.revenueCollected,
      occupied, available: rooms.filter((room) => room.status === "available").length,
      dirty: rooms.filter((room) => room.status === "dirty").length,
      maintenance: rooms.filter((room) => room.status === "maintenance").length,
      occupancyPercent: Math.round((occupied / this.rooms.length) * 100),
      guestHistory: this.bookings.map((booking) => ({ ...booking,
        name: this.guests.find((guest) => guest.guestId === booking.guestId)?.name || "Unknown guest",
        roomNumber: booking.assignedRoomNumber,
        roomType: booking.roomType,
        rate: this.rooms.find((room) => room.roomType === booking.roomType)?.nightlyRate || 0,
        checkInDay: booking.day, checkInTime: booking.checkInHour === null ? "—" : `${String(booking.checkInHour).padStart(2, "0")}:00`,
        checkOutDay: booking.checkOutHour === null ? null : booking.day,
        checkOutTime: booking.checkOutHour === null ? null : `${String(booking.checkOutHour).padStart(2, "0")}:00`,
        nights: booking.totalAmount ? 1 : null, totalBill: booking.totalAmount,
        status: booking.status === "checked_in" ? "In house" : booking.status === "checked_out" ? "Checked out" : booking.status
      }))
    };
  }

  validationError(name, phone) {
    const cleanName = String(name || "").trim();
    const cleanPhone = String(phone || "").trim();
    if (!cleanName) return { error: "Enter a guest name." };
    if (cleanName.length > 40) return { error: "Guest name must be 40 characters or fewer." };
    if (cleanPhone.length > 24) return { error: "Phone number must be 24 characters or fewer." };
    return { name: cleanName, phone: cleanPhone };
  }

  book(name, phone, roomType) {
    const values = this.validationError(name, phone);
    if (values.error) return { status: 400, body: { error: values.error } };
    if (!["standard", "deluxe"].includes(roomType)) return { status: 400, body: { error: "Choose a standard or deluxe room." } };
    if (this.bookings.some((booking) => booking.day === this.day && ["confirmed", "checked_in"].includes(booking.status) && this.guests.find((guest) => guest.guestId === booking.guestId)?.name.toLowerCase() === values.name.toLowerCase())) {
      return { status: 409, body: { error: `${values.name} already has an active booking or stay today.` } };
    }
    if (this.availableRooms(roomType).length <= this.bookingsFor(roomType)) {
      return { status: 409, body: { error: `No unreserved available ${roomType} rooms. Booking declined to prevent overbooking.` } };
    }
    const guest = this.findOrCreateGuest(values.name, values.phone);
    this.bookings.unshift(new Booking(this.nextBookingId++, guest.guestId, roomType, this.day));
    this.log(`${values.name} booked a ${roomType} room for day ${this.day}.`);
    return { status: 200, body: this.snapshot() };
  }

  checkIn(name, phone, roomType, bookingId) {
    const values = this.validationError(name, phone);
    if (values.error) return { status: 400, body: { error: values.error } };
    if (this.rooms.some((room) => room.status === "occupied" && this.guests.find((guest) => guest.guestId === room.guestId)?.name.toLowerCase() === values.name.toLowerCase())) {
      return { status: 409, body: { error: `${values.name} is already checked in.` } };
    }
    let booking;
    if (bookingId) {
      booking = this.bookings.find((item) => item.bookingId === Number(bookingId) && item.status === "confirmed" &&
        this.guests.find((guest) => guest.guestId === item.guestId)?.name.toLowerCase() === values.name.toLowerCase());
      if (!booking || booking.day !== this.day) return { status: 404, body: { error: "The confirmed booking for this guest was not found for today." } };
    } else booking = this.bookings.find((item) => item.day === this.day && item.status === "confirmed" &&
      this.guests.find((guest) => guest.guestId === item.guestId)?.name.toLowerCase() === values.name.toLowerCase());
    const selectedType = booking ? booking.roomType : roomType;
    if (!["standard", "deluxe"].includes(selectedType)) return { status: 400, body: { error: "Choose a standard or deluxe room type for this walk-in." } };
    const available = this.availableRooms(selectedType);
    const room = booking ? available[0] : available.length > this.bookingsFor(selectedType) ? available[0] : null;
    if (!room) {
      if (booking) {
        booking.status = "turned_away";
        booking.checkInHour = this.currentHour;
        this.log(`${values.name} was turned away: their booked room type was unavailable.`);
      } else {
        const guest = this.findOrCreateGuest(values.name, values.phone);
        const turnedAway = new Booking(this.nextBookingId++, guest.guestId, selectedType, this.day);
        turnedAway.status = "turned_away";
        turnedAway.checkInHour = this.currentHour;
        this.bookings.unshift(turnedAway);
        this.log(`${values.name} was turned away: no available ${selectedType} room.`);
      }
      return { status: 409, body: { error: `No available ${selectedType} room. The guest was turned away; no room was overbooked.`, state: this.snapshot() } };
    }
    const guest = this.findOrCreateGuest(values.name, values.phone);
    room.status = "occupied";
    room.guestId = guest.guestId;
    if (!booking) {
      booking = new Booking(this.nextBookingId++, guest.guestId, selectedType, this.day);
      this.bookings.unshift(booking);
    }
    const walkIn = !booking;
    booking.assignedRoomNumber = room.roomNumber;
    booking.status = "checked_in";
    booking.checkInHour = this.currentHour;
    this.guestsCheckedIn += 1;
    this.log(`${values.name} checked into ${room.roomType} room ${room.roomNumber}${walkIn ? " as a walk-in" : " from their booking"}.`);
    return { status: 200, body: this.snapshot() };
  }

  checkOut(name) {
    const guestName = String(name || "").trim();
    const booking = this.bookings.find((item) => item.status === "checked_in" && this.guests.find((guest) => guest.guestId === item.guestId)?.name.toLowerCase() === guestName.toLowerCase());
    if (!booking) return { status: 404, body: { error: `${guestName || "Guest"} is not checked in.` } };
    const room = this.rooms.find((item) => item.roomNumber === booking.assignedRoomNumber);
    const nights = Math.max(1, this.day - booking.day);
    booking.status = "checked_out";
    booking.checkOutHour = this.currentHour;
    booking.totalAmount = room.nightlyRate * nights;
    room.status = "dirty";
    room.guestId = null;
    this.guestsCheckedOut += 1;
    this.revenueCollected += booking.totalAmount;
    this.log(`${guestName} checked out of room ${room.roomNumber}. Bill ₹${booking.totalAmount.toLocaleString("en-IN")} for ${nights} night${nights === 1 ? "" : "s"}; room is dirty.`);
    return { status: 200, body: this.snapshot() };
  }

  cancelBooking(bookingId) {
    const booking = this.bookings.find((item) => item.bookingId === Number(bookingId) && item.status === "confirmed");
    if (!booking) return { status: 404, body: { error: "Only a confirmed booking can be cancelled." } };
    booking.status = "cancelled";
    this.log(`${this.guests.find((guest) => guest.guestId === booking.guestId)?.name} cancelled booking ${booking.bookingId}.`);
    return { status: 200, body: this.snapshot() };
  }

  setRoomStatus(roomNumber, status) {
    const room = this.rooms.find((item) => item.roomNumber === String(roomNumber));
    if (!room) return { status: 404, body: { error: "Room not found." } };
    if (status === "available" && room.status === "dirty") {
      room.status = "available";
      this.log(`Housekeeping cleaned room ${room.roomNumber}; it is available again.`);
    } else if (status === "maintenance" && room.status === "available") {
      const confirmed = this.bookingsFor(room.roomType);
      if (this.availableRooms(room.roomType).length <= confirmed) return { status: 409, body: { error: "This room is needed for a confirmed booking, so it cannot be put into maintenance." } };
      room.status = "maintenance";
      this.log(`Room ${room.roomNumber} was taken out of service for maintenance.`);
    } else if (status === "available" && room.status === "maintenance") {
      room.status = "available";
      this.log(`Room ${room.roomNumber} returned from maintenance and is available.`);
    } else return { status: 409, body: { error: `Room ${room.roomNumber} cannot change from ${room.status} to ${status}.` } };
    return { status: 200, body: this.snapshot() };
  }

  advanceHour() {
    if (this.currentHour >= 23) return { status: 409, body: { error: "The hotel day has ended. Start a new day to continue." } };
    this.currentHour += 1;
    this.log(`Time advanced to ${this.time()}.`);
    return { status: 200, body: this.snapshot() };
  }

  endDay() {
    this.log(`Day ended. ${this.rooms.filter((room) => room.status === "occupied").length} guest(s) remain in the hotel.`);
    const report = this.snapshot();
    for (const booking of this.bookings) {
      if (booking.day === this.day && booking.status === "confirmed") {
        booking.status = "turned_away";
        this.log(`Booking ${booking.bookingId} was marked turned_away at closing.`);
      }
    }
    this.day += 1;
    this.currentHour = 9;
    this.guestsCheckedIn = 0;
    this.guestsCheckedOut = 0;
    this.revenueCollected = 0;
    this.log(`Day ${this.day} opened.`);
    return { status: 200, body: { report, state: this.snapshot() } };
  }
}

let hotel = new Hotel();

function sendJson(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(body));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let data = "";
    request.on("data", (chunk) => {
      data += chunk;
      if (data.length > 10_000) reject(new Error("Request is too large."));
    });
    request.on("end", () => {
      try { resolve(JSON.parse(data || "{}")); }
      catch { reject(new Error("Invalid JSON request.")); }
    });
    request.on("error", reject);
  });
}

function serveFile(response, pathname) {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.resolve(PUBLIC_DIR, `.${requested}`);
  if (!filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) { response.writeHead(403); return response.end("Forbidden"); }
  fs.readFile(filePath, (error, data) => {
    if (error) { response.writeHead(404); return response.end("Not found"); }
    const extension = path.extname(filePath);
    const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8" };
    response.writeHead(200, { "Content-Type": types[extension] || "application/octet-stream" });
    response.end(data);
  });
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  if (url.pathname.startsWith("/api/")) {
    if (request.method === "GET" && url.pathname === "/api/state") return sendJson(response, 200, hotel.snapshot());
    try {
      let result;
      if (request.method === "POST") {
        const body = await readJson(request);
        if (url.pathname === "/api/bookings") result = hotel.book(body.name, body.phone, body.roomType);
        else if (url.pathname === "/api/check-in") result = hotel.checkIn(body.name, body.phone, body.roomType, body.bookingId);
        else if (url.pathname === "/api/check-out") result = hotel.checkOut(body.name);
        else if (url.pathname === "/api/cancel-booking") result = hotel.cancelBooking(body.bookingId);
        else if (url.pathname === "/api/clean-room") result = hotel.setRoomStatus(body.roomNumber, "available");
        else if (url.pathname === "/api/room-maintenance") result = hotel.setRoomStatus(body.roomNumber, body.status);
        else if (url.pathname === "/api/next-hour") result = hotel.advanceHour();
        else if (url.pathname === "/api/end-day") result = hotel.endDay();
        else if (url.pathname === "/api/reset") { hotel = new Hotel(); result = { status: 200, body: hotel.snapshot() }; }
        else result = { status: 404, body: { error: "API route not found." } };
      } else result = { status: 404, body: { error: "API route not found." } };
      return sendJson(response, result.status, result.body);
    } catch (error) { return sendJson(response, 400, { error: error.message }); }
  }
  if (request.method !== "GET") { response.writeHead(405); return response.end("Method not allowed"); }
  serveFile(response, decodeURIComponent(url.pathname));
});

server.listen(PORT, () => console.log(`Hotel Day Simulator is running at http://localhost:${PORT}`));

