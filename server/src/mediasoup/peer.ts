import type {
  Consumer,
  DtlsParameters,
  MediaKind,
  Producer,
  RtpCapabilities,
  RtpParameters,
  Transport,
} from "mediasoup/types";

export default class Peer {
  public id: string;
  public name: string;
  public transports: Map<string, Transport>;
  public consumers: Map<string, Consumer>;
  public producers: Map<string, Producer>;

  constructor(peer_id: string, name: string) {
    this.id = peer_id;
    this.name = name;
    this.transports = new Map();
    this.consumers = new Map();
    this.producers = new Map();
  }

  addTransport(transport: Transport) {
    this.transports.set(transport.id, transport);
  }

  async connectTransport(transport_id: string, dtlsParameters: DtlsParameters) {
    // console.log(".................", this.transports.get(transport_id));
    if (!this.transports.has(transport_id)) return;

    await this.transports.get(transport_id)?.connect({
      dtlsParameters: dtlsParameters,
    });
    // console.log(".................", this.transports.get(transport_id));
  }

  async createProducer(
    producerTransportId: string,
    rtpParameters: RtpParameters,
    kind: MediaKind
  ) {
    //TODO handle null errors
    // console.log(this.transports.get(producerTransportId));

    let producer = await this.transports.get(producerTransportId)?.produce({
      kind,
      rtpParameters,
    });

    console.log(producer);

    if (!producer) {
      throw new Error("Producer not found");
    }

    this.producers.set(producer.id, producer);
    const name = this.name;
    const producers = this.producers;
    producer.on("transportclose", function () {
      console.log("Producer transport close", {
        name: `${name}`,
        consumer_id: `${producer.id}`,
      });
      producer.close();
      producers.delete(producer.id);
    });

    return producer;
  }

  async createConsumer(
    consumer_transport_id: string,
    producer_id: string,
    rtpCapabilities: RtpCapabilities
  ) {
    let consumerTransport = this.transports.get(consumer_transport_id);
    let producer = this.producers.get(producer_id);
    let consumer = null;
    try {
      consumer = await consumerTransport?.consume({
        producerId: producer_id,
        rtpCapabilities,
        paused: producer?.kind === "video",
      });
    } catch (error) {
      console.error("Consume failed", error);
      return;
    }
    if (!consumer) {
      throw new Error("Peer not found");
    }
    if (consumer?.type === "simulcast") {
      await consumer.setPreferredLayers({
        spatialLayer: 2,
        temporalLayer: 2,
      });
    }

    this.consumers.set(consumer.id, consumer);
    const name = this.name;
    const consumers = this.consumers;
    consumer.on("transportclose", function () {
      console.log("Consumer transport close", {
        name: `${name}`,
        consumer_id: `${consumer.id}`,
      });
      consumers.delete(consumer.id);
    });

    return {
      consumer,
      params: {
        producerId: producer_id,
        id: consumer.id,
        kind: consumer.kind,
        rtpParameters: consumer.rtpParameters,
        type: consumer.type,
        producerPaused: consumer.producerPaused,
      },
    };
  }

  closeProducer(producer_id: string) {
    try {
      this.producers.get(producer_id)?.close();
    } catch (e) {
      console.warn(e);
    }

    this.producers.delete(producer_id);
  }

  getProducer(producer_id: string) {
    return this.producers.get(producer_id);
  }

  close() {
    this.transports.forEach((transport) => transport.close());
  }

  removeConsumer(consumer_id: string) {
    this.consumers.delete(consumer_id);
  }
}
