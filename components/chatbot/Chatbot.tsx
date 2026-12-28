"use client";

import { useEffect, useRef, useState } from "react";
import {
  Bot,
  Send,
  X,
  Download,
  MessageCircle,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type Message = {
  role: "user" | "assistant";
  content: string;
};

const quickPrompts = [
  "Who is Samuel?",
  "What has Samuel built?",
  "What does Samuel do at ModofX?",
  "Which clients has Samuel worked with?",
  "Which skills does Samuel have?",
  "How can I contact Samuel?",
];

export default function Chatbot() {
  const [open, setOpen] = useState(false);

  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      content: "Hello, I am Samuel's assistant. Ask me about the projects, the experience, the skills or how to get in touch.",
    },
  ]);

  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages, loading]);

  async function sendMessage(customMessage?: string) {
    const message = customMessage ?? input;

    if (!message.trim() || loading) return;

    setMessages((prev) => [
      ...prev,
      {
        role: "user",
        content: message,
      },
    ]);

    setInput("");
    setLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          message,
        }),
      });

      const data = await response.json();

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            data.reply ||
            data.response ||
            data.message ||
            "Sorry, I couldn't generate a response.",
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            "Something went wrong while contacting the AI assistant.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      {/* Floating Button */}

      {!open && (
        <button
          type="button"
          aria-label="Open the assistant"
          onClick={() => setOpen(true)}
          className="fixed bottom-4 right-4 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-[#35d0ba] text-[#0b070d] shadow-lg transition-colors hover:bg-[#6fe6d5]"
        >
          <MessageCircle size={28} />
        </button>
      )}

      {/* Chat Window */}

      {open && (
        <div className="fixed bottom-0 right-0 z-50 flex h-[100dvh] w-full flex-col overflow-hidden border border-[#4a2434] bg-[#1c0e16] shadow-2xl sm:bottom-6 sm:right-6 sm:h-[min(700px,85dvh)] sm:w-[420px] sm:rounded-xl">

                    {/* Header */}

          <div className="flex items-center justify-between border-b border-[#4a2434] bg-[#0b070d] px-6 py-5">

            <div className="flex items-center gap-4">

              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#35d0ba] text-[#0b070d]">

                <Bot size={22} />

              </div>

              <div>

                <h3 className="font-semibold text-[#fff6e3]">
                  Ask about Samuel
                </h3>


              </div>

            </div>

            <button
              type="button"
              aria-label="Close the assistant"
              onClick={() => setOpen(false)}
              className="rounded-full p-2 transition hover:bg-[#33182a]"
            >
              <X size={20} />
            </button>

          </div>

          {/* Resume Button */}

          <div className="border-b border-[#4a2434] bg-[#1c0e16] px-6 py-4">

            <a
              href="/resume/resume.pdf"
              download
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#35d0ba] px-5 py-3 font-medium text-[#0b070d] transition hover:opacity-90"
            >
              <Download size={18} />
              Download Resume
            </a>

          </div>

          {/* Quick Prompts */}

          <div className="border-b border-[#4a2434] bg-[#0b070d] px-4 py-4">

            <div className="flex flex-wrap gap-2">

              {quickPrompts.map((prompt) => (

                <button
                  key={prompt}
                  onClick={() => sendMessage(prompt)}
                  className="whitespace-nowrap rounded-full border border-[#4a2434] bg-[#1c0e16] px-3 py-1.5 text-sm transition hover:border-[#35d0ba] hover:bg-[#35d0ba] hover:text-[#0b070d]"
                >
                  {prompt}
                </button>

              ))}

            </div>

          </div>

          {/* Messages */}

          <div
            data-lenis-prevent
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-[#0b070d] p-5"
          >
            <div className="space-y-5">


            {messages.map((message, index) => (

              <div
                key={index}
                className={`flex ${
                  message.role === "user"
                    ? "justify-end"
                    : "justify-start"
                }`}
              >

                <div
                  className={`max-w-[90%] rounded-xl px-5 py-4 text-[15px] leading-7 shadow-sm ${
                    message.role === "assistant"
                      ? "bg-[#1c0e16] text-[#fff6e3]"
                      : "bg-[#35d0ba] text-[#0b070d]"
                  }`}
                >


                  <div className={`prose prose-sm max-w-none ${message.role === "assistant" ? "prose-invert" : "text-[#0b070d] prose-p:text-[#0b070d]"}`}>

                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {message.content}
                    </ReactMarkdown>

                  </div>

                </div>

              </div>

            ))}

            {loading && (

              <div className="flex justify-start">

                <div className="rounded-xl bg-[#1c0e16] px-5 py-4 shadow-sm">

                  <div className="flex gap-2">

                    <span className="h-2 w-2 animate-bounce rounded-full bg-[#35d0ba]" />

                    <span
                      className="h-2 w-2 animate-bounce rounded-full bg-[#35d0ba]"
                      style={{ animationDelay: "0.15s" }}
                    />

                    <span
                      className="h-2 w-2 animate-bounce rounded-full bg-[#35d0ba]"
                      style={{ animationDelay: "0.3s" }}
                    />

                  </div>

                </div>

              </div>

            )}

            <div ref={bottomRef} />

            </div>
          </div>

              {/* Input */}

          <div className="border-t border-[#4a2434] bg-[#1c0e16] p-5">

            <div className="flex items-center gap-3 rounded-lg border border-[#4a2434] px-4 py-3 focus-within:border-[#35d0ba]">

              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    sendMessage();
                  }
                }}
                aria-label="Your question"
                placeholder="Ask a question"
                className="flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#c9c5bb]"
              />

              <button
                type="button"
                aria-label="Send"
                onClick={() => sendMessage()}
                disabled={loading}
                className="flex h-11 w-11 items-center justify-center rounded-full bg-[#35d0ba] text-[#0b070d] transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send size={18} />
              </button>

            </div>


          </div>

        </div>
      )}
    </>
  );
}