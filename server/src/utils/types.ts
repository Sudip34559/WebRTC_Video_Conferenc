import type {
  DtlsParameters,
  IceCandidate,
  IceParameters,
  Transport,
} from "mediasoup/types";

export interface WebRtcTransportResult {
  transport: Transport;
  params: {
    id: string;
    iceParameters: IceParameters;
    iceCandidates: IceCandidate[];
    dtlsParameters: DtlsParameters;
  };
}
