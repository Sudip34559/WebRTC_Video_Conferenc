import type {
  RouterRtpCodecCapability,
  TransportListenIp,
  WorkerLogLevel,
  WorkerLogTag,
} from "mediasoup/types";
import os from "os";

export const config = {
  listenIp: "0.0.0.0",
  listenPort: 4000,
  mediasoup: {
    numWorkers: os.cpus().length, // Fixed os.cpus() call
    worker: {
      rtcMinPort: 10000,
      rtcMaxPort: 59999, // ✅ FIXED: 50k ports for production
      logLevel: (process.env.NODE_ENV === "production"
        ? "warn"
        : "debug") as WorkerLogLevel,
      logTags: ["info", "ice", "dtls", "rtp", "srtp", "rtcp"] as WorkerLogTag[],
    },
    // Router settings
    router: {
      mediaCodecs: [
        {
          kind: "audio",
          mimeType: "audio/opus",
          clockRate: 48000,
          channels: 2,
        },
        {
          kind: "video",
          mimeType: "video/VP8",
          clockRate: 90000,
          parameters: {
            "x-google-start-bitrate": 1000,
          },
        },
        // ✅ ADDED: H.264 for broader browser support
        {
          kind: "video",
          mimeType: "video/H264",
          clockRate: 90000,
          parameters: {
            "packetization-mode": 1,
            "profile-level-id": "42e01f",
          },
        },
      ] as RouterRtpCodecCapability[],
    },
    // WebRtcTransport settings
    webRtcTransport: {
      listenIps: [
        {
          ip: "0.0.0.0",
          announcedIp: process.env.MEDIASOUP_ANNOUNCED_IP || "127.0.0.1", // ✅ DYNAMIC
        },
      ] as TransportListenIp[],
      maxIncomingBitrate: 2000000, // ✅ INCREASED for HD video
      initialAvailableOutgoingBitrate: 1000000,
    },
  },
};
