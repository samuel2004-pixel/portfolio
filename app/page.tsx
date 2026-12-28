import Chatbot from "@/components/chatbot/Chatbot";
import Ride from "@/components/ride/Ride";
import Timetable from "@/components/ride/Timetable";

export default function Home() {
  return (
    <>
      <Ride />
      <Timetable />
      <Chatbot />
    </>
  );
}
