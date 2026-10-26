
import express from "express";

import {
  verifyTicket,
  checkInTicket,
} from "../controllers/ticketController.js";

import { protectAdmin } from "../middleware/auth.js";

const ticketRouter = express.Router();

// Only authenticated admins can access these routes
ticketRouter.use(protectAdmin);

// Verify QR ticket
ticketRouter.post("/verify", verifyTicket);

// Check in QR ticket
ticketRouter.post("/check-in", checkInTicket);

export default ticketRouter;
