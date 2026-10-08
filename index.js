import express from "express";
import "dotenv/config";
import http from "http";
import { Server } from "socket.io";
import axios from "axios";

const app = express();
app.use(express.json());

const server = http.createServer(app);
const port = process.env.PORT || 5000;

const io = new Server(server, {
  cors: {
    origin: process.env.NEXT_BASE_URL,
  },
});

// handler me error aaye to process crash na ho (unhandled rejection)
const logError = (label, error) => {
  console.log(label, error?.response?.data || error?.message || error);
};

io.on("connection", (socket) => {
  //identity event listen
  socket.on("identity", async (userId) => {
    try {
      await axios.post(`${process.env.NEXT_BASE_URL}/api/socket/connect`, {
        userId,
        socketId: socket.id,
      });
    } catch (error) {
      logError("identity error", error);
    }
  });

  //location update listener

  socket.on("update-location", async ({ userId, latitude, longitude } = {}) => {
    try {
      const location = {
        type: "Point",
        coordinates: [longitude, latitude],
      };
      const { data } = await axios.post(
        `${process.env.NEXT_BASE_URL}/api/socket/update-location`,
        {
          userId,
          location,
        },
      );
      // sirf delivery boy ki location sabko bhejte hain, customer ki nahi
      if (data?.role === "deliveryBoy") {
        io.emit("update-deliveryBoy-location", {
          userId,
          location,
        });
      }
    } catch (error) {
      logError("update-location error", error);
    }
  });

  //join room
  socket.on("join-room", (roomId) => {
    if (typeof roomId !== "string" || !roomId) return;
    socket.join(roomId);
  });

  socket.on("send-message", async (message) => {
    try {
      const { data } = await axios.post(
        `${process.env.NEXT_BASE_URL}/api/chat/save`,
        message,
      );
      // DB me save hone ke baad hi room me bhejo (saved message me _id hota hai)
      const saved = data?.message || message;
      io.to(String(message.roomId)).emit("receive-message", {
        _id: saved._id,
        roomId: String(saved.roomId),
        senderId: String(saved.senderId),
        text: saved.text,
        time: saved.time,
      });
    } catch (error) {
      logError("send-message error", error);
    }
  });

  socket.on("disconnect", () => {
    console.log("user disConnected", socket.id);
  });
});

app.post("/notify", (req, res) => {
  const { event, data, socketId } = req.body || {};
  if (!event) {
    return res.status(400).json({ success: false, message: "event required" });
  }
  if (socketId) {
    io.to(socketId).emit(event, data);
  } else {
    io.emit(event, data);
  }

  return res.status(200).json({
    success: true,
  });
});

server.listen(port, () => {
  console.log("server started at", port);
});
