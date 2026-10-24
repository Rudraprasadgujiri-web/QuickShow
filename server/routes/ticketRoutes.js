
import express from "express";

const ticketRouter = express.Router();

// Ticket verification and check-in handlers
// must be connected to the existing controller
// after confirming its exported function names.

ticketRouter.post("/verify", (req, res) => {
  return res.status(501).json({
    success: false,
    message: "Ticket verification is not configured.",
  });
});

ticketRouter.post("/check-in", (req, res) => {
  return res.status(501).json({
    success: false,
    message: "Ticket check-in is not configured.",
  });
});

export default ticketRouter;
