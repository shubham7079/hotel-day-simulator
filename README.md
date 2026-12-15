# The Goodstay Hotel — Day Simulator

A small JavaScript hotel operations website. Run a pretend front desk for one day: check guests in and out, track room status and revenue, move the clock forward, and review the shift report.

## Run it

You need Node.js 18 or newer. From this project folder, run:

```sh
npm start
```

Then open [http://localhost:3000](http://localhost:3000) in a browser. Stop the server with `Ctrl+C`.

On Windows, you can double-click `Start Hotel Simulator.bat` to start the server and open the dashboard automatically.

You can also open `public/index.html` directly. In that mode, the interface uses browser storage for the simulation, so check-in, check-out, and shift actions still work without starting Node.

There are no third-party packages to install. The server uses Node's built-in HTTP module, and the responsive dashboard uses HTML, CSS, and browser JavaScript. Google Fonts are used when the browser has internet access; system fonts are used as a fallback.

## Try a sample run

1. Create a booking for Maya in a Standard room.
2. Check Maya in from the Bookings list.
3. Create another booking, then cancel it to release its room.
4. Check in Jordan as a walk-in to an available Deluxe room.
5. Move time forward, check Maya out, and review her calculated bill.
6. Mark Maya's room available for the next guest.
7. Open Guest history to review the stay records, then end the day.

Use the circular reset button to restore the starting state.

## Rules in this practice version

- The hotel has five rooms in two types: standard (₹2,500/night) and deluxe (₹4,000/night). Each room is available, occupied, dirty, or under maintenance.
- A confirmed booking holds capacity in its room type. The exact room number is assigned at check-in.
- Walk-in check-in requires available inventory after confirmed bookings are accounted for.
- Each guest can occupy one room at a time. Check-out marks the room dirty and calculates the bill from the room's nightly rate.
- A stay's bill is its nightly rate multiplied by the number of nights, with a one-night minimum.
- Housekeeping changes dirty rooms back to available. Available rooms can be placed into and restored from maintenance, unless doing so would leave a confirmed booking without inventory.
- Cancelling a confirmed booking releases its capacity. When inventory is full, the hotel declines new bookings and turns away walk-ins rather than overbooking.
- Guest phone numbers are optional. Booking statuses are `confirmed`, `checked_in`, `checked_out`, `cancelled`, or `turned_away`.
- The simulation starts at 09:00 and advances in one-hour steps.
- Ending the day shows a report and starts the next day. Guests who were still staying remain in their rooms.
- State lives in server memory, so restarting the server resets the simulation.

These are example rules for practice. Follow the actual interview task if it gives different rules.

## How it is organized

- `server.js` defines `Room`, `Guest`, `Booking`, and `Hotel`. The `Hotel` owns the collections and runs check-in, checkout, booking, cancellation, housekeeping, maintenance, clock, and end-of-day logic.
- `public/index.html` provides the page structure.
- `public/styles.css` contains the responsive styling.
- `public/app.js` renders the state and calls the API.

The dashboard includes overview metrics, a room status board, booking management, housekeeping and maintenance actions, recent activity, an in-house guest list, searchable booking history, responsive navigation, check-in and check-out dialogs, and an end-of-shift report. Booking records include the assigned room, check-in/out hour, status, guest, and final bill. Records remain available across simulated days until the simulation is reset; in direct-file mode they are saved in browser storage.

The API routes are `GET /api/state` and `POST /api/bookings`, `/api/check-in`, `/api/check-out`, `/api/cancel-booking`, `/api/clean-room`, `/api/room-maintenance`, `/api/next-hour`, `/api/end-day`, and `/api/reset`.

## A concise explanation for practice

“I modeled the system with four classes. Hotel is the source of truth for rooms, guests, bookings, logs, and collected revenue. Each Room tracks its number, standard or deluxe type, rupee rate, and available, occupied, dirty, or maintenance status. A Booking stores the guest, requested type, assigned room, lifecycle status, check-in and checkout hour, and final amount. The Hotel checks confirmed capacity before accepting bookings or walk-ins, so it does not overbook. Checkout calculates the bill and marks the room dirty; housekeeping makes it available again. The dashboard shows room status, bookings, guest records, and the shift report.”

Be ready to explain how you would change room types, pricing, timing, or the daily report if the task requirements asked for something different.

