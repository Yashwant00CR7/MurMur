// client/src/components/WelcomeScreen.jsx
import React from "react";
import { Users } from "lucide-react";
import { useNavigate } from "react-router-dom";
import Owl from "./Owl";

const WelcomeScreen = () => {
  const navigate = useNavigate();

  return (
    <div className="relative flex-1 flex flex-col items-center justify-center p-8 bg-light-bg dark:bg-dark-bg text-center select-none overflow-y-auto">
      <div className="aura-backdrop absolute inset-0 pointer-events-none" />
      <div className="relative flex flex-col items-center">
        <Owl size={190} />
        <h1 className="font-display text-4xl font-extrabold text-light-main dark:text-dark-main mt-8 max-w-md leading-[1.1]">
          Who's on your mind?
        </h1>
        <p className="text-[15px] text-light-muted dark:text-dark-muted mt-3 max-w-xs">
          Pick a chat on the left, or tap someone who's awake.
        </p>
        <button
          onClick={() => navigate("/dashboard/friends")}
          className="dusk-fill tap-scale mt-7 inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-semibold"
        >
          <Users className="w-4 h-4" />
          See all friends
        </button>
      </div>
    </div>
  );
};

export default WelcomeScreen;
