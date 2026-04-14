import { useState } from "react";
import Room from "./Room";

export default function App() {
  const [name, setName] = useState("");
  const [joined, setJoined] = useState(false);

  if (joined) {
    return <Room name={name} onLeave={() => setJoined(false)} />;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100vh", fontFamily: "sans-serif" }}>
      <h1>Omegle Clone</h1>
      <input
        type="text"
        placeholder="Enter your name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && name.trim()) setJoined(true);
        }}
        style={{ padding: "12px 16px", fontSize: "16px", borderRadius: "8px", border: "1px solid #ccc", width: "250px" }}
      />
      <button
        onClick={() => name.trim() && setJoined(true)}
        style={{ marginTop: "12px", padding: "12px 32px", fontSize: "16px", borderRadius: "8px", border: "none", background: "#2563eb", color: "white", cursor: "pointer" }}
      >
        Start
      </button>
    </div>
  );
}
