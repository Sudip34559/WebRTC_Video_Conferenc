import { Server } from "socket.io";
import { createRouter } from "./worker";
import type {
  DtlsParameters,
  Producer,
  Router,
  RtpCapabilities,
  RtpParameters,
  MediaKind,
} from "mediasoup/types";

import { config } from "../utils/config";
import type Peer from "./peer";
import type { WebRtcTransportResult } from "../utils/types";

export default class Room {
  public id: string;
  public router: Router;
  private io: Server;
  public peers: Map<string, Peer>;

  private constructor(id: string, io: Server, router: Router) {
    this.id = id;
    this.io = io;
    this.router = router;
    this.peers = new Map();
  }

  static async create(roomId: string, io: Server): Promise<Room> {
    const router = await createRouter();

    return new Room(roomId, io, router);
  }

  addPeer(peer: Peer) {
    this.peers.set(peer.id, peer);
  }

  getProducerListForPeer(peer_id: string) {
    const producerList: {
      producer_id: string;
      peer_id: string;
      peer_name: string;
    }[] = [];

    this.peers.forEach((peer: Peer, id: string) => {
      if (id !== peer_id) {
        peer.producers.forEach((producer: Producer) => {
          producerList.push({
            producer_id: producer.id,
            peer_id: peer.id, // ✅ ADDED
            peer_name: peer.name, // ✅ ADDED
          });
        });
      }
    });
    return producerList;
  }

  getRtpCapabilities() {
    // console.log("rtpCapabilities", this.router.rtpCapabilities);
    return this.router.rtpCapabilities;
  }

  async createWebRtcTransport(peer_id: string): Promise<WebRtcTransportResult> {
    const { maxIncomingBitrate, initialAvailableOutgoingBitrate } =
      config.mediasoup.webRtcTransport;

    const transport = await this.router.createWebRtcTransport({
      listenIps: config.mediasoup.webRtcTransport.listenIps,
      enableUdp: true,
      enableTcp: true,
      preferUdp: true,
      initialAvailableOutgoingBitrate,
    });
    if (maxIncomingBitrate) {
      try {
        await transport.setMaxIncomingBitrate(maxIncomingBitrate);
      } catch (error) {
        throw new Error("somthing went wrong while generating transport");
      }
    }

    transport.on("dtlsstatechange", function (this: Room, dtlsState: string) {
      if (dtlsState === "closed") {
        const peer = this.peers.get(peer_id);
        if (!peer) return;

        console.log("Transport close", { name: peer.name });
        transport.close();
      }
    });

    transport.on("@close", () => {
      console.log("Transport close", { name: this.peers.get(peer_id)?.name });
    });

    console.log("Adding transport", { transportId: transport.id });
    this.peers.get(peer_id)?.addTransport(transport);

    console.log(this.peers.get(peer_id)?.transports.get(transport.id));

    return {
      transport,
      params: {
        id: transport.id,
        iceParameters: transport.iceParameters,
        iceCandidates: transport.iceCandidates,
        dtlsParameters: transport.dtlsParameters,
      },
    };
  }

  async connectPeerTransport(
    peer_id: string,
    transport_id: string,
    dtlsParameters: DtlsParameters
  ) {
    if (!this.peers.has(peer_id)) return;
    console.log("peer_id", peer_id);

    await this.peers
      .get(peer_id)
      ?.connectTransport(transport_id, dtlsParameters);

    // console.log(
    //   ".................connect",
    //   this.peers.get(peer_id)?.transports.get(transport_id)
    // );
  }

  async produce(
    peer_id: string,
    producerTransportId: string,
    rtpParameters: RtpParameters,
    kind: MediaKind
  ): Promise<string> {
    const peer = this.peers.get(peer_id);
    console.log("peer_id", peer_id);

    if (!peer) {
      throw new Error("Peer not found");
    }

    // console.log(
    //   "........produce",
    //   this.peers.get(peer_id)?.transports.get(producerTransportId)
    // );

    const producer = await peer.createProducer(
      producerTransportId,
      rtpParameters,
      kind
    );

    this.broadCast(peer_id, "newProducers", [
      {
        producer_id: producer.id,
        peer_id: peer_id, // ✅ Include peer_id
        peer_name: this.peers.get(peer_id)?.name, // ✅ Include name
      },
    ]);

    return producer.id;
  }

  async consume(
    peer_id: string,
    consumerTransportId: string,
    producerId: string,
    rtpCapabilities: RtpCapabilities
  ): Promise<any> {
    console.log(producerId);

    console.log(
      ".............",
      this.router.canConsume({
        producerId,
        rtpCapabilities,
      })
    );

    if (
      !this.router.canConsume({
        producerId,
        rtpCapabilities,
      })
    ) {
      throw new Error("Cannot consume");
    }

    const peer = this.peers.get(peer_id);
    if (!peer) {
      throw new Error("Peer not found");
    }

    const result = await peer.createConsumer(
      consumerTransportId,
      producerId,
      rtpCapabilities
    );

    if (!result) {
      throw new Error("Failed to create consumer");
    }

    const { consumer, params } = result;

    consumer.on("producerclose", () => {
      console.log("Consumer closed due to producerclose event", {
        name: peer.name,
        consumer_id: consumer.id,
      });

      peer.removeConsumer(consumer.id);

      // notify client
      this.io.to(peer_id).emit("consumerClosed", {
        consumer_id: consumer.id,
      });
    });

    return params;
  }

  async removePeer(peer_id: string) {
    this.peers.get(peer_id)?.close();
    this.peers.delete(peer_id);
  }

  closeProducer(peer_id: string, producer_id: string) {
    this.peers.get(peer_id)?.closeProducer(producer_id);
  }

  broadCast(peer_id: string, name: string, data: any) {
    for (let otherID of Array.from(this.peers.keys()).filter(
      (id) => id !== peer_id
    )) {
      this.send(otherID, name, data);
    }
  }

  send(peer_id: string, name: string, data: any) {
    this.io.to(peer_id).emit(name, data);
  }

  getPeers() {
    return this.peers;
  }

  toJson() {
    return {
      id: this.id,
      peers: JSON.stringify([...this.peers]),
    };
  }
}
