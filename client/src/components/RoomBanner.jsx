// client/src/components/RoomBanner.jsx — "a call is going on in this group"
import React from "react";
import { Phone, Video } from "lucide-react";
import { useRooms } from "../context/RoomContext";

const RoomBanner = ({ convId }) => {
  const { running, room, enterRoom } = useRooms();
  const call = running[convId];
  if (!call || room?.roomId === call.roomId) return null;
  const names = call.people.map((p) => p.name.split(" ")[0]);
  return (
    <button type="button" onClick={() => enterRoom(call)} className="w-full flex items-center gap-2.5 px-4 py-2.5 bg-emerald-600 text-white text-left">
      {call.type === "video" ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
      <span className="flex-1 min-w-0 text-[13px] font-semibold truncate">{names.slice(0, 2).join(", ")}{names.length > 2 && ` +${names.length - 2}`} {names.length === 1 ? "is" : "are"} on a call</span>
      <span className="px-3 py-1 rounded-full bg-white text-emerald-700 text-xs font-bold">Join</span>
    </button>
  );
};
export default RoomBanner;
