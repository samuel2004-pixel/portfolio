type Props = {
  role: "user" | "assistant";
  content: string;
};

export default function ChatMessage({ role, content }: Props) {
  return (
    <div
      className={`p-3 rounded-xl max-w-[80%] whitespace-pre-wrap ${
        role === "user"
          ? "bg-[#22D3EE] text-[#0A0E1A] ml-auto"
          : "bg-[#132036] text-[#E6F1FF] mr-auto"
      }`}
    >
      {content}
    </div>
  );
}