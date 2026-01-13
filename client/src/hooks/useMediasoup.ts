import { useEffect, useRef, useState, useCallback } from "react";
import { Device } from "mediasoup-client";
import {
  Transport,
  Producer,
  Consumer,
  RtpCapabilities,
  IceParameters,
  IceCandidate,
  DtlsParameters,
  MediaKind,
  RtpParameters,
} from "mediasoup-client/types";
import { io, Socket } from "socket.io-client";
type ConsumerType = "simple" | "simulcast" | "svc" | "pipe";
type MediaTag = "audio" | "camera" | "screen";
interface UseMediasoupProps {
  serverUrl: string;
  roomId: string;
  userName: string;
}

interface RemotePeer {
  id: string;
  name: string;
  audioConsumer?: Consumer;
  videoConsumer?: Consumer;
  audioStream?: MediaStream;
  videoStream?: MediaStream;
}

type RouterRtpCapabilitiesResponse = RtpCapabilities | { error: string };
type WebRtcTransportResponce =
  | {
      id: string;
      iceParameters: IceParameters;
      iceCandidates: IceCandidate[];
      dtlsParameters: DtlsParameters;
    }
  | { error: string };

type ConsumeResponce =
  | {
      producerId: string;
      id: string;
      kind: MediaKind;
      type: ConsumerType;
      rtpParameters: RtpParameters;
      producerPaused: boolean;
    }
  | { error: string };

type JoinResponce =
  | {
      id: string;
      peer: {
        id: string;
        name: string;
        transports: Map<string, Transport>;
        consumers: Map<string, Consumer>;
        producers: Map<string, Producer>;
      };
    }
  | { error: string };

export const useMediasoup = ({
  serverUrl,
  roomId,
  userName,
}: UseMediasoupProps) => {
  const [isConnected, setIsConnected] = useState(false);
  const [isJoined, setIsJoined] = useState(false);
  const [remotePeers, setRemotePeers] = useState<Map<string, RemotePeer>>(
    new Map()
  );
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [isAudioEnabled, setIsAudioEnabled] = useState(true);
  const [isVideoEnabled, setIsVideoEnabled] = useState(true);
  const [isScreenEnabled, setIsScreenEnabled] = useState(false);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const deviceRef = useRef<Device | null>(null);
  const hasJoinedRef = useRef(false);
  const producerTransportRef = useRef<Transport | null>(null);
  const consumerTransportRef = useRef<Transport | null>(null);
  const audioProducerRef = useRef<Producer | null>(null);
  const videoProducerRef = useRef<Producer | null>(null);
  const screenProducerRef = useRef<Producer | null>(null);
  const consumersRef = useRef<Map<string, Consumer>>(new Map());

  // Get RTP Capabilities
  const getRtpCapabilities = (): Promise<RtpCapabilities> => {
    return new Promise((resolve, reject) => {
      socketRef.current?.emit(
        "getRouterRtpCapabilities",
        {},
        (data: RouterRtpCapabilitiesResponse) => {
          if ("error" in data) {
            reject(data.error);
          } else {
            resolve(data);
          }
        }
      );
    });
  };
  // Load Device
  const loadDevice = useCallback(async () => {
    try {
      const device = new Device();
      deviceRef.current = device;

      const rtpCapabilities = await getRtpCapabilities();
      console.log(rtpCapabilities);

      await device.load({ routerRtpCapabilities: rtpCapabilities });

      console.log("Device loaded");
    } catch (error) {
      console.error("Error loading device:", error);
    }
  }, []);

  // Create Transport
  const createTransport = async (
    direction: "send" | "recv"
  ): Promise<Transport> => {
    return new Promise((resolve, reject) => {
      socketRef.current?.emit(
        "createWebRtcTransport",
        {},
        async (data: WebRtcTransportResponce) => {
          if ("error" in data) {
            reject(data.error);
            return;
          }

          const transport =
            direction === "send"
              ? deviceRef.current!.createSendTransport(data)
              : deviceRef.current!.createRecvTransport(data);

          transport.on(
            "connect",
            async ({ dtlsParameters }, callback, errback) => {
              try {
                socketRef.current?.emit(
                  "connectTransport",
                  {
                    transport_id: transport.id,
                    dtlsParameters,
                  },
                  () => {
                    callback();
                  }
                );
              } catch (error) {
                errback(error as Error);
              }
            }
          );

          if (direction === "send") {
            transport.on(
              "produce",
              async ({ kind, rtpParameters }, callback, errback) => {
                try {
                  socketRef.current?.emit(
                    "produce",
                    {
                      producerTransportId: transport.id,
                      kind,
                      rtpParameters,
                    },
                    ({ producer_id }: { producer_id: string }) => {
                      callback({ id: producer_id });
                    }
                  );
                } catch (error) {
                  errback(error as Error);
                }
              }
            );
          }

          resolve(transport);
        }
      );
    });
  };

  // Produce Media
  const produce = useCallback(
    async (track: MediaStreamTrack, mediaTag?: MediaTag) => {
      if (!producerTransportRef.current) {
        producerTransportRef.current = await createTransport("send");
      }

      const producer = await producerTransportRef.current.produce({
        track,
        appData: { mediaTag },
      });

      if (mediaTag === "audio") {
        audioProducerRef.current = producer;
      } else if (mediaTag === "screen") {
        screenProducerRef.current = producer;
      } else {
        videoProducerRef.current = producer;
      }

      return producer;
    },
    []
  );

  // Consume Media
  const consumeMedia = useCallback(
    async (producerData: {
      producer_id: string;
      peer_id: string;
      peer_name: string;
    }) => {
      if (!consumerTransportRef.current) {
        consumerTransportRef.current = await createTransport("recv");
      }

      // console.log("producerId", producerId);

      return new Promise((resolve, reject) => {
        socketRef.current?.emit(
          "consume",
          {
            consumerTransportId: consumerTransportRef.current!.id,
            producerId: producerData.producer_id,
            rtpCapabilities: deviceRef.current!.rtpCapabilities,
          },
          async (data: ConsumeResponce) => {
            if ("error" in data) {
              reject(data.error);
              return;
            }

            const consumer = await consumerTransportRef.current!.consume({
              id: data.id,
              producerId: data.producerId,
              kind: data.kind,
              rtpParameters: data.rtpParameters,
            });

            consumersRef.current.set(consumer.id, consumer);

            socketRef.current?.emit(
              "resume",
              { room_id: roomId, consumer_id: consumer.id },
              () => {
                console.log("Consumer resumed");
              }
            );

            // Update remote peers
            setRemotePeers((prev) => {
              const newPeers = new Map(prev);
              let peer = newPeers.get(producerData.peer_id); // ✅ Correct peer_id

              if (!peer) {
                // ✅ CREATE new peer if doesn't exist
                peer = {
                  id: producerData.peer_id,
                  name: producerData.peer_name || "User",
                };
                newPeers.set(producerData.peer_id, peer);
              }

              if (peer) {
                if (consumer.kind === "audio") {
                  peer.audioConsumer = consumer;
                  peer.audioStream = new MediaStream([consumer.track]);
                } else {
                  peer.videoConsumer = consumer;
                  peer.videoStream = new MediaStream([consumer.track]);
                }
              }
              return newPeers;
            });

            resolve(consumer);
          }
        );
      });
    },
    [roomId]
  );

  // Start Publishing
  const startPublishing = async () => {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const hasMic = devices.some((d) => d.kind === "audioinput");
      const hasCam = devices.some((d) => d.kind === "videoinput");
      setIsVideoEnabled(hasCam);
      setIsAudioEnabled(hasMic);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: hasCam,
        audio: hasMic,
      });

      setLocalStream(stream);

      const audioTrack = stream.getAudioTracks()[0];
      const videoTrack = stream.getVideoTracks()[0];

      if (audioTrack) {
        await produce(audioTrack, "audio");
      }

      if (videoTrack) {
        await produce(videoTrack, "camera");
      }

      // Get existing producers
      socketRef.current?.emit("getProducers");
    } catch (error) {
      console.error("Error starting publishing:", error);
    }
  };

  const startScreenShare = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 15 },
        audio: false,
      });
      const screenTrack = stream.getVideoTracks()[0];

      if (screenProducerRef.current) {
        screenProducerRef.current.replaceTrack({ track: screenTrack }); // ✅ Replace if exists
      } else {
        const producer = await produce(screenTrack, "screen");
        screenProducerRef.current = producer;
      }

      setScreenStream(stream);
      socketRef.current?.emit("getProducers");
    } catch (error) {
      console.error("Screen share error:", error);
      setIsScreenEnabled(false);
    }
  }, [produce]);

  // Toggle Audio
  const toggleAudio = useCallback(() => {
    if (audioProducerRef.current) {
      if (isAudioEnabled) {
        audioProducerRef.current.pause();
      } else {
        audioProducerRef.current.resume();
      }
      setIsAudioEnabled(!isAudioEnabled);
    }

    if (localStream) {
      localStream.getAudioTracks().forEach((track) => {
        track.enabled = !isAudioEnabled;
      });
    }
  }, [isAudioEnabled, localStream]);

  // Toggle Video
  const toggleVideo = useCallback(() => {
    if (videoProducerRef.current) {
      if (isVideoEnabled) {
        videoProducerRef.current.pause();
      } else {
        videoProducerRef.current.resume();
      }
      setIsVideoEnabled(!isVideoEnabled);
    }

    if (localStream) {
      localStream.getVideoTracks().forEach((track) => {
        track.enabled = !isVideoEnabled;
      });
    }
  }, [isVideoEnabled, localStream]);

  // Toggle Screen
  const toggleScreen = useCallback(() => {
    if (isScreenEnabled) {
      // ✅ DISABLE screen share
      screenProducerRef.current?.pause();
      screenStream?.getVideoTracks().forEach((track) => track.stop());
      setScreenStream(null);
    } else {
      // ✅ ENABLE screen share
      startScreenShare();
    }
    setIsScreenEnabled(!isScreenEnabled);
  }, [isScreenEnabled, screenStream, startScreenShare]);

  // Exit Room
  const exitRoom = useCallback(() => {
    return new Promise((resolve) => {
      // Stop local stream
      localStream?.getTracks().forEach((track) => track.stop());

      // Close producers
      audioProducerRef.current?.close();
      videoProducerRef.current?.close();
      screenProducerRef.current?.close();

      // Close consumers
      consumersRef.current.forEach((consumer) => consumer.close());

      // Close transports
      producerTransportRef.current?.close();
      consumerTransportRef.current?.close();

      socketRef.current?.emit("exitRoom", {}, (response: string) => {
        console.log("Exit room:", response);
        setIsJoined(false);
        setLocalStream(null);
        setRemotePeers(new Map());
        resolve(response);
      });
    });
  }, [localStream]);

  // Initialize Socket Connection
  useEffect(() => {
    const socket = io(serverUrl, {
      query: { roomId },
      path: "/ws",
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      console.log("Socket connected");
      setIsConnected(true);
    });

    socket.on("disconnect", () => {
      console.log("Socket disconnected");
      setIsConnected(false);
    });

    socket.on(
      "newProducers",
      async (
        producers: { producer_id: string; peer_id: string; peer_name: string }[]
      ) => {
        console.log("New producers:", producers);
        for (const producer of producers) {
          await consumeMedia(producer);
        }
      }
    );

    socket.on("consumerClosed", ({ consumer_id }: { consumer_id: string }) => {
      console.log("Consumer closed:", consumer_id);
      const consumer = consumersRef.current.get(consumer_id);
      if (consumer) {
        consumer.close();
        consumersRef.current.delete(consumer_id);
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      hasJoinedRef.current = false;
    };
  }, [serverUrl, consumeMedia, roomId]);

  // Create Room
  const createRoom = useCallback(async (): Promise<boolean> => {
    return new Promise((resolve) => {
      socketRef.current?.emit(
        "createRoom",
        { room_id: roomId },
        (response: string) => {
          if (response === "already exists" || response === roomId) {
            console.log("Room created or exists:", roomId);
            resolve(true);
          } else {
            resolve(false);
          }
        }
      );
    });
  }, [roomId]);

  // Join Room
  const joinRoom = useCallback(async () => {
    return new Promise((resolve, reject) => {
      socketRef.current?.emit(
        "join",
        { room_id: roomId, name: userName },
        async (data: JoinResponce) => {
          if ("error" in data) {
            console.error("Error joining room:", data.error);
            reject(data.error);
            return;
          }

          console.log("Joined room:", data);
          setIsJoined(true);

          // Initialize device
          await loadDevice();
          resolve(data);
        }
      );
    });
  }, [roomId, userName, loadDevice]);

  return {
    hasJoinedRef,
    isConnected,
    isJoined,
    remotePeers,
    localStream,
    isAudioEnabled,
    isVideoEnabled,
    isScreenEnabled,
    createRoom,
    joinRoom,
    startPublishing,
    startScreenShare,
    toggleAudio,
    toggleVideo,
    toggleScreen,
    exitRoom,
  };
};
