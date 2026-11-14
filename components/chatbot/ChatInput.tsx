"use client";

import { useState } from "react";

type Props = {
  onSend: (message: string) => void;
};

export default function ChatInput({ onSend }: Props) {
  const [message, setMessage] = useState("");

  function send() {
    if (!message.trim()) return;

    onSend(message);
    setMessage("");
  }

  return (
    <div className="flex gap-2 mt-4">
      <input
        type="text"
        value={message}
        placeholder="Ask me anything..."
        onChange={(e) => setMessage(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") send();
        }}
        className="flex-1 rounded-xl border border-[#1E2A44] bg-[#0A0E1A] text-white placeholder-[#64748B] p-3 outline-none focus:ring-2 focus:ring-[#22D3EE]"
      />

      <button
        onClick={send}
        className="rounded-xl bg-[#22D3EE] px-6 text-[#0A0E1A] font-semibold hover:bg-[#67E8F9] transition"
      >
        Send
      </button>
    </div>
  );
}