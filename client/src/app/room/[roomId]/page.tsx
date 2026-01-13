"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useMediasoup } from "@/hooks/useMediasoup";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  Users,
  Monitor,
  MonitorOff,
} from "lucide-react";

export default function RoomPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const roomId = params.roomId as string;
  const userName = searchParams.get("name") || "User";
  // const [userName, setUserName] = useState("User");
  const [isInitialized, setIsInitialized] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideosRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const hasInitializedRef = useRef(false);

  const {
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
  } = useMediasoup({
    serverUrl: process.env.NEXT_PUBLIC_WS_URL || "http://localhost:4000",
    roomId,
    userName,
  });

  // Initialize room
  useEffect(() => {
    if (!isConnected || hasInitializedRef.current || isInitialized) {
      return; // DEAD STOP
    }

    const initRoom = async () => {
      if (!isInitialized && isConnected) {
        console.log("isInitializing....");

        await createRoom();
        await joinRoom();
        await startPublishing();
        setIsInitialized(true);
        console.log("isInitialized");
        hasInitializedRef.current = true;
      }
    };

    initRoom();
  }, [isConnected, isInitialized, createRoom, joinRoom, startPublishing]);

  useEffect(() => {
    if (!isScreenEnabled) return;

    const run = async () => {
      await startScreenShare();
    };

    run();
  }, [isScreenEnabled, startScreenShare]);

  // Display local stream
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream]);

  // Display remote streams
  useEffect(() => {
    remotePeers.forEach((peer, peerId) => {
      const videoElement = remoteVideosRef.current.get(peerId);
      if (videoElement && peer.videoStream) {
        videoElement.srcObject = peer.videoStream;
      }
    });
  }, [remotePeers]);

  const handleLeave = async () => {
    await exitRoom();
    router.push("/");
  };
  console.log(
    isConnected,
    isJoined,
    remotePeers,
    localStream,
    isAudioEnabled,
    isVideoEnabled
  );
  return (
    <div className="min-h-screen bg-linear-to-br from-gray-900 via-gray-800 to-gray-900">
      {/* Header */}
      <div className="fixed top-0 left-0 right-0 z-50 bg-black/50 backdrop-blur-lg border-b border-gray-700">
        <div className="container mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Badge variant="secondary" className="gap-2">
              <div
                className={`w-2 h-2 rounded-full ${
                  isConnected ? "bg-green-500" : "bg-red-500"
                }`}
              />
              {isConnected ? "Connected" : "Disconnected"}
            </Badge>
            <span className="text-sm text-gray-400">Room: {roomId}</span>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="gap-2">
              <Users className="w-4 h-4" />
              {remotePeers.size + 1}
            </Badge>
          </div>
        </div>
      </div>

      {/* Video Grid */}
      <div className="container mx-auto px-4 pt-20 pb-32">
        <div
          className={`grid gap-4 ${
            remotePeers.size === 0
              ? "grid-cols-1"
              : remotePeers.size === 1
              ? "grid-cols-2"
              : remotePeers.size <= 4
              ? "grid-cols-2 md:grid-cols-2"
              : "grid-cols-2 md:grid-cols-3"
          }`}
        >
          {/* Local Video */}
          <Card className="relative overflow-hidden bg-gray-900 border-gray-700 aspect-video">
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
            {!isVideoEnabled && (
              <div className="absolute inset-0 flex items-center justify-center bg-gray-800">
                <Avatar className="w-24 h-24">
                  <AvatarFallback className="text-2xl">
                    {userName.charAt(0).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
              </div>
            )}
            <div className="absolute bottom-3 left-3 flex items-center gap-2">
              <Badge className="bg-blue-600 hover:bg-blue-700">
                You ({userName})
              </Badge>
              {!isAudioEnabled && (
                <Badge variant="destructive" className="gap-1">
                  <MicOff className="w-3 h-3" />
                </Badge>
              )}
            </div>
          </Card>

          {/* Remote Videos */}
          {Array.from(remotePeers.entries()).map(([peerId, peer]) => (
            <Card
              key={peerId}
              className="relative overflow-hidden bg-gray-900 border-gray-700 aspect-video"
            >
              <video
                ref={(el) => {
                  if (el) remoteVideosRef.current.set(peerId, el);
                }}
                autoPlay
                playsInline
                className="w-full h-full object-cover"
              />
              {!peer.videoStream && (
                <div className="absolute inset-0 flex items-center justify-center bg-gray-800">
                  <Avatar className="w-24 h-24">
                    <AvatarFallback className="text-2xl">
                      {peer.name.charAt(0).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                </div>
              )}
              <div className="absolute bottom-3 left-3">
                <Badge variant="secondary">{peer.name}</Badge>
              </div>
            </Card>
          ))}
        </div>
      </div>

      {/* Controls */}
      <div className="fixed bottom-0 left-0 right-0 z-50 bg-black/50 backdrop-blur-lg border-t border-gray-700">
        <div className="container mx-auto px-4 py-6">
          <div className="flex items-center justify-center gap-4">
            <Button
              size="lg"
              variant={isAudioEnabled ? "secondary" : "destructive"}
              className="rounded-full w-14 h-14"
              onClick={toggleAudio}
            >
              {isAudioEnabled ? (
                <Mic className="w-5 h-5" />
              ) : (
                <MicOff className="w-5 h-5" />
              )}
            </Button>

            <Button
              size="lg"
              variant={isVideoEnabled ? "secondary" : "destructive"}
              className="rounded-full w-14 h-14"
              onClick={toggleVideo}
            >
              {isVideoEnabled ? (
                <Video className="w-5 h-5" />
              ) : (
                <VideoOff className="w-5 h-5" />
              )}
            </Button>

            <Button
              size="lg"
              variant="destructive"
              className="rounded-full w-14 h-14"
              onClick={handleLeave}
            >
              <PhoneOff className="w-5 h-5" />
            </Button>

            <Button
              size="lg"
              variant={isVideoEnabled ? "secondary" : "destructive"}
              className="rounded-full w-14 h-14"
              onClick={toggleScreen}
            >
              {isScreenEnabled ? (
                <Monitor className="w-5 h-5" />
              ) : (
                <MonitorOff className="w-5 h-5" />
              )}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
