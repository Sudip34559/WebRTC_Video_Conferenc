import { Server } from "socket.io";
import Room from "../mediasoup/room";
import Peer from "../mediasoup/peer";
import { getRandomValues, randomUUID } from "node:crypto";

export const websocketConnection = (
  wsServer: Server,
  roomList: Map<string, Room>
) => {
  console.log("websocket server is running...");

  wsServer.on("connection", (socket) => {
    console.log("websocket server connected");

    socket.on("createRoom", async ({ room_id }, callback) => {
      if (roomList.has(room_id)) {
        callback("already exists");
      } else {
        console.log("Created room", { room_id: room_id });
        roomList.set(room_id, await Room.create(room_id, wsServer));
        callback(room_id);
      }
    });

    socket.on("join", ({ room_id, name }, cb) => {
      if (socket.peer_id) {
        console.log("Socket already joined with peer_id:", socket.peer_id);
        return cb({ error: "Already joined" });
      }
      if (!roomList.has(room_id)) {
        return cb({ error: "Room does not exist" });
      }
      const peer_id = randomUUID();
      console.log("User joined", {
        room_id: room_id,
        peer_id: peer_id,
        name: name,
      });

      if (!roomList.has(room_id)) {
        return cb({
          error: "Room does not exist",
        });
      }

      roomList.get(room_id)?.addPeer(new Peer(peer_id, name));
      socket.room_id = room_id;
      socket.peer_id = peer_id;

      cb(roomList.get(room_id)?.toJson());
    });

    socket.on("getProducers", () => {
      if (!socket.room_id || !socket.peer_id) return;
      if (!roomList.has(socket.room_id)) return;
      console.log("Get producers", {
        name: `${
          roomList.get(socket.room_id)?.getPeers().get(socket.peer_id)?.name
        }`,
      });

      // send all the current producer to newly joined member
      let producerList = roomList
        .get(socket.room_id)
        ?.getProducerListForPeer(socket.peer_id);

      socket.emit("newProducers", producerList);
    });

    socket.on("getRouterRtpCapabilities", ({ peer_id }, callback) => {
      if (!socket.room_id || !socket.peer_id)
        return callback({ error: "Room does not exist" });
      console.log("Get RouterRtpCapabilities", {
        name: `${
          roomList.get(socket.room_id)?.getPeers().get(socket.peer_id)?.name
        }`,
      });

      try {
        callback(roomList.get(socket.room_id)?.getRtpCapabilities());
      } catch (e) {
        callback({
          error: e,
        });
      }
    });

    socket.on("createWebRtcTransport", async (_, callback) => {
      if (!socket.room_id || !socket.peer_id) return;
      console.log("Create webrtc transport", {
        name: `${
          roomList.get(socket.room_id)?.getPeers().get(socket.peer_id)?.name
        }`,
      });

      try {
        const room = roomList.get(socket.room_id);
        if (!room) {
          return;
        }

        const result = await room.createWebRtcTransport(socket.peer_id);
        if (!result?.params) {
          return;
        }
        // console.log(result);

        callback(result?.params);
      } catch (err) {
        console.error(err);
        callback({
          error: err,
        });
      }
    });

    socket.on(
      "connectTransport",
      async ({ transport_id, dtlsParameters }, callback) => {
        if (!socket.room_id || !socket.peer_id) return;
        console.log("Connect transport", {
          name: `${
            roomList.get(socket.room_id)?.getPeers().get(socket.peer_id)?.name
          }`,
        });

        // console.log("success");

        if (!roomList.has(socket.room_id)) return;
        await roomList
          .get(socket.room_id)
          ?.connectPeerTransport(socket.peer_id, transport_id, dtlsParameters);
        console.log(
          "..................",
          roomList
            .get(socket.room_id)
            ?.peers.get(socket.peer_id)
            ?.transports.get(transport_id)
        );

        callback("success");
      }
    );

    socket.on(
      "produce",
      async ({ kind, rtpParameters, producerTransportId }, callback) => {
        if (!socket.room_id || !socket.peer_id) {
          return callback({ error: "not is a room" });
        }
        if (!roomList.has(socket.room_id)) {
          return callback({ error: "not is a room" });
        }

        console.log(
          "..........................abc",
          roomList.get(socket.room_id)?.getPeers()
        );

        let producer_id = await roomList
          .get(socket.room_id)
          ?.produce(socket.peer_id, producerTransportId, rtpParameters, kind);

        console.log("Produce", {
          type: `${kind}`,
          name: `${
            roomList.get(socket.room_id)?.getPeers().get(socket.peer_id)?.name
          }`,
          id: `${producer_id}`,
        });

        callback({
          producer_id,
        });
      }
    );

    socket.on(
      "consume",
      async (
        { consumerTransportId, producerId, rtpCapabilities },
        callback
      ) => {
        if (!socket.room_id || !socket.peer_id) return;

        console.log(producerId);

        //TODO null handling
        let params = await roomList
          .get(socket.room_id)
          ?.consume(
            socket.peer_id,
            consumerTransportId,
            producerId,
            rtpCapabilities
          );

        console.log("Consuming", {
          name: `${
            roomList.get(socket.room_id) &&
            roomList.get(socket.room_id)?.getPeers().get(socket.peer_id)?.name
          }`,
          producer_id: `${producerId}`,
          consumer_id: `${params.id}`,
        });

        callback(params);
      }
    );

    socket.on("resume", async ({ room_id, consumer_id }, callback) => {
      const consumer = roomList
        .get(room_id)
        ?.getPeers()
        ?.get(consumer_id)
        ?.consumers.get(consumer_id);
      await consumer?.resume();
      callback();
    });

    socket.on("getMyRoomInfo", (_, cb) => {
      if (!socket.room_id) return;
      cb(roomList.get(socket.room_id)?.toJson());
    });

    socket.on("disconnect", () => {
      if (!socket.room_id || !socket.peer_id) return;
      console.log("Disconnect", {
        name: `${
          roomList.get(socket.room_id) &&
          roomList.get(socket.room_id)?.getPeers().get(socket.peer_id)?.name
        }`,
      });

      if (!socket.room_id) return;
      roomList.get(socket.room_id)?.removePeer(socket.peer_id);
    });

    socket.on("producerClosed", ({ producer_id }) => {
      if (!socket.room_id || !socket.peer_id) return;
      console.log("Producer close", {
        name: `${
          roomList.get(socket.room_id) &&
          roomList.get(socket.room_id)?.getPeers().get(socket.peer_id)?.name
        }`,
      });

      roomList.get(socket.room_id)?.closeProducer(socket.peer_id, producer_id);
    });

    socket.on("exitRoom", async (_, callback) => {
      if (!socket.room_id || !socket.peer_id) return;
      console.log("Exit room", {
        name: `${
          roomList.get(socket.room_id) &&
          roomList.get(socket.room_id)?.getPeers().get(socket.peer_id)?.name
        }`,
      });

      if (!roomList.has(socket.room_id)) {
        callback({
          error: "not currently in a room",
        });
        return;
      }
      // close transports
      await roomList.get(socket.room_id)?.removePeer(socket.peer_id);
      if (roomList.get(socket.room_id)?.getPeers().size === 0) {
        roomList.delete(socket.room_id);
      }

      socket.room_id = undefined;
      socket.peer_id = undefined;

      callback("successfully exited room");
    });
  });
};
