import express from "express";
import {
  createBooking,
  createCheckoutForExistingBooking,
  getOccupiedSeats,
  holdSeats,
  releaseSeatHold,
} from "../controllers/bookingController.js";

const bookingRouter = express.Router();

bookingRouter.post("/hold", holdSeats);
bookingRouter.post("/release-hold", releaseSeatHold);
bookingRouter.get("/seats/:showId", getOccupiedSeats);
bookingRouter.post("/create", createBooking);
bookingRouter.post(
  "/checkout/:bookingId",
  createCheckoutForExistingBooking
);

export default bookingRouter;