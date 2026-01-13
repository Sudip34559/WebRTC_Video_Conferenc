import "socket.io";

declare module "socket.io" {
  interface Socket {
    room_id?: string;
    peer_id?: string;
  }
}
