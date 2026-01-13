import express from "express";
import { Server } from "socket.io";
import "dotenv/config";
import { createServer } from "http";
import cors from "cors";

const app = express();
const server = createServer(app);
const socketServer = new Server(server, {
  path: "/ws",
  cors: {
    origin: "http://localhost:3000", // ✅ correct
    methods: ["GET", "POST"],
    credentials: true,
  },
});

app.use(
  cors({
    origin: "http://localhost:3000", // ✅ correct
    credentials: true,
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get("/api", (req, res) => {
  res.send("SFU Signaling Server is running");
});

let roomList = new Map();

console.log(roomList);

export { server, socketServer, roomList };
