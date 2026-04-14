import { useEffect, useRef, useState } from "react";

const WS_URL = "ws://localhost:8080";

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
};

interface RoomProps {
  name: string;
  onLeave: () => void;
}

interface ChatMessage {
  from: string;
  text: string;
}

type Status = "connecting" | "waiting" | "matched" | "partner-left";

export default function Room({ name, onLeave }: RoomProps) {
  const [status, setStatus] = useState<Status>("connecting");
  const [partnerName, setPartnerName] = useState("");
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    let cancelled = false;

    async function start() {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      const ws = new WebSocket(WS_URL);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: "join", name }));
      };

      ws.onmessage = async (event) => {
        const msg = JSON.parse(event.data);

        switch (msg.type) {
          case "waiting":
            setStatus("waiting");
            break;

          case "matched":
            setStatus("matched");
            setPartnerName(msg.partnerName);
            setMessages([]);
            if (pcRef.current) break;
            createPeerConnection(ws, stream);
            if (msg.shouldOffer) {
              const offer = await pcRef.current!.createOffer();
              await pcRef.current!.setLocalDescription(offer);
              ws.send(JSON.stringify({ type: "offer", data: offer }));
            }
            break;

          case "offer": {
            if (!pcRef.current) createPeerConnection(ws, stream);
            await pcRef.current!.setRemoteDescription(
              new RTCSessionDescription(msg.data)
            );
            const answer = await pcRef.current!.createAnswer();
            await pcRef.current!.setLocalDescription(answer);
            ws.send(JSON.stringify({ type: "answer", data: answer }));
            break;
          }

          case "answer":
            await pcRef.current?.setRemoteDescription(
              new RTCSessionDescription(msg.data)
            );
            break;

          case "ice-candidate":
            await pcRef.current?.addIceCandidate(
              new RTCIceCandidate(msg.data)
            );
            break;

          case "chat":
            setMessages((prev) => [
              ...prev,
              { from: msg.name, text: msg.text },
            ]);
            break;

          case "partner-left":
            setPartnerName("");
            setMessages([]);
            if (remoteVideoRef.current) {
              remoteVideoRef.current.srcObject = null;
            }
            pcRef.current?.close();
            pcRef.current = null;
            // Server will follow up with "waiting" to re-queue us
            setStatus("partner-left");
            break;
        }
      };

      ws.onclose = () => {
        if (!cancelled) {
          setStatus("partner-left");
          setPartnerName("");
        }
      };
    }

    function createPeerConnection(ws: WebSocket, stream: MediaStream) {
      const pc = new RTCPeerConnection(ICE_SERVERS);
      pcRef.current = pc;

      stream.getTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      pc.ontrack = (event) => {
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = event.streams[0];
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          ws.send(
            JSON.stringify({ type: "ice-candidate", data: event.candidate })
          );
        }
      };
    }

    start();

    return () => {
      cancelled = true;
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      pcRef.current?.close();
      wsRef.current?.close();
    };
  }, []);

  function toggleVideo() {
    const stream = localStreamRef.current;
    if (!stream) return;
    const track = stream.getVideoTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      setVideoEnabled(track.enabled);
    }
  }

  function toggleAudio() {
    const stream = localStreamRef.current;
    if (!stream) return;
    const track = stream.getAudioTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      setAudioEnabled(track.enabled);
    }
  }

  function sendChat() {
    const text = chatInput.trim();
    if (!text || !wsRef.current) return;
    wsRef.current.send(JSON.stringify({ type: "chat", name, text }));
    setMessages((prev) => [...prev, { from: name, text }]);
    setChatInput("");
  }

  function handleLeave() {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    pcRef.current?.close();
    wsRef.current?.close();
    onLeave();
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100vh", fontFamily: "sans-serif", background: "#111", color: "white" }}>
      {/* Status bar */}
      <div style={{ padding: "12px 16px", textAlign: "center", borderBottom: "1px solid #333" }}>
        {status === "connecting" && <span>Connecting...</span>}
        {status === "waiting" && <span>Waiting for someone to join...</span>}
        {status === "matched" && <span>Connected with <strong>{partnerName}</strong></span>}
        {status === "partner-left" && <span>Partner left the chat.</span>}
      </div>

      {/* Main content: videos + chat */}
      <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>
        {/* Videos */}
        <div style={{ flex: 1, display: "flex", gap: "12px", padding: "12px", minWidth: 0 }}>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center" }}>
            <p style={{ margin: "0 0 6px", fontSize: "14px" }}>You ({name})</p>
            <video
              ref={localVideoRef}
              autoPlay
              muted
              playsInline
              style={{ width: "100%", flex: 1, borderRadius: "12px", background: "#333", objectFit: "cover" }}
            />
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center" }}>
            <p style={{ margin: "0 0 6px", fontSize: "14px" }}>
              {status === "matched" ? partnerName : "Partner"}
            </p>
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              style={{ width: "100%", flex: 1, borderRadius: "12px", background: "#333", objectFit: "cover" }}
            />
          </div>
        </div>

        {/* Chat panel */}
        {status === "matched" && (
          <div style={{ width: "300px", display: "flex", flexDirection: "column", borderLeft: "1px solid #333" }}>
            <div style={{ padding: "10px 12px", borderBottom: "1px solid #333", fontSize: "14px", fontWeight: 600 }}>
              Chat
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: "8px 12px", display: "flex", flexDirection: "column", gap: "6px" }}>
              {messages.map((msg, i) => (
                <div key={i} style={{ alignSelf: msg.from === name ? "flex-end" : "flex-start" }}>
                  <div style={{
                    background: msg.from === name ? "#2563eb" : "#333",
                    padding: "6px 10px",
                    borderRadius: "8px",
                    fontSize: "14px",
                    maxWidth: "220px",
                    wordBreak: "break-word",
                  }}>
                    {msg.from !== name && (
                      <div style={{ fontSize: "11px", color: "#aaa", marginBottom: "2px" }}>{msg.from}</div>
                    )}
                    {msg.text}
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
            <div style={{ display: "flex", borderTop: "1px solid #333" }}>
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && sendChat()}
                placeholder="Type a message..."
                style={{ flex: 1, padding: "10px 12px", background: "transparent", border: "none", color: "white", outline: "none", fontSize: "14px" }}
              />
              <button
                onClick={sendChat}
                style={{ padding: "10px 16px", background: "#2563eb", border: "none", color: "white", cursor: "pointer", fontSize: "14px" }}
              >
                Send
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Controls */}
      <div style={{ display: "flex", justifyContent: "center", gap: "12px", padding: "12px", borderTop: "1px solid #333" }}>
        <button
          onClick={toggleVideo}
          style={{
            padding: "10px 20px", fontSize: "14px", borderRadius: "8px", border: "none", cursor: "pointer",
            background: videoEnabled ? "#333" : "#dc2626", color: "white",
          }}
        >
          {videoEnabled ? "Turn Off Video" : "Turn On Video"}
        </button>
        <button
          onClick={toggleAudio}
          style={{
            padding: "10px 20px", fontSize: "14px", borderRadius: "8px", border: "none", cursor: "pointer",
            background: audioEnabled ? "#333" : "#dc2626", color: "white",
          }}
        >
          {audioEnabled ? "Mute" : "Unmute"}
        </button>
        <button
          onClick={handleLeave}
          style={{ padding: "10px 20px", fontSize: "14px", borderRadius: "8px", border: "none", background: "#dc2626", color: "white", cursor: "pointer" }}
        >
          Leave
        </button>
      </div>
    </div>
  );
}
