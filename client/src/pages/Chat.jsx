// client/src/pages/Chat.jsx
import React, { useState } from "react";
import { Pin } from "lucide-react";
import ChatHeader from "../components/ChatHeader";
import MessageList from "../components/MessageList";
import MessageInput from "../components/MessageInput";
import WelcomeScreen from "../components/WelcomeScreen";
import ChatCustomizerModal from "../components/ChatCustomizerModal";
import { useChat, PRESET_WALLPAPERS } from "../context/ChatContext";
import { SelectionBar } from "../components/chat/MessageMenu";
import { TimerSheet } from "../components/chat/ChatSheets";
import RoomBanner from "../components/RoomBanner";
import { jumpTo } from "../components/MessageList";
import { activePins, isBlocked, useChatStore } from "../utils/chatStore";
import { toast } from "../utils/toast";
import { useBackClose } from "../hooks/useBackClose";
import { auraVars } from "../utils/aura";

/** The latest pins; each tap shows the next one. */
const PinBar = ({ convId }) => {
  const pins = activePins(convId, useChatStore((s) => s.pinEvents));
  const [at, setAt] = useState(0);
  if (!pins.length) return null;
  const pin = pins[at % pins.length];
  return (
    <button type="button" onClick={() => { jumpTo(pin.target); setAt((n) => n + 1); }}
      className="w-full flex items-center gap-2.5 px-4 py-2 bg-light-surface/90 dark:bg-dark-sidebar/90 backdrop-blur-xl border-b border-light-border/60 dark:border-dark-border/60 text-left">
      <Pin className="w-4 h-4 text-primary dark:text-secondary flex-shrink-0" />
      <span className="flex-1 min-w-0 text-[13px] text-light-main dark:text-dark-main truncate"><b>{pin.from}</b> {pin.preview}</span>
      {pins.length > 1 && <span className="text-[11px] font-semibold text-light-muted dark:text-dark-muted">{(at % pins.length) + 1}/{pins.length}</span>}
    </button>
  );
};

const Chat = ({ onBack }) => {
  const { activeConversation, activeParticipant, chatCustomization, selectedIds, clearSelected, blockPerson } = useChat();
  const [showTimer, setShowTimer] = useState(false);
  const blockedPeople = useChatStore((s) => s.blocked);
  const [showCustomizer, setShowCustomizer] = useState(false);

  // Text an icebreaker puts into the composer; the nonce lets the same one be picked twice
  const [draft, setDraft] = useState(null);

  useBackClose(showCustomizer, () => setShowCustomizer(false));

  useBackClose(selectedIds.length > 0, clearSelected);

  if (!activeConversation || !activeParticipant) {
    return <WelcomeScreen />;
  }

  const group = activeConversation.isGroup;
  const blocked = !group && isBlocked(activeParticipant.id, blockedPeople);
  const mayTime = !group || (activeConversation.kind === "group" && (activeConversation.isAdmin || activeConversation.settings.edit !== "admins"));
  const quiet = group && activeConversation.settings?.send === "admins" && !activeConversation.isAdmin;

  const selectedWallpaper =
    PRESET_WALLPAPERS.find((w) => w.id === chatCustomization.wallpaperId) || PRESET_WALLPAPERS[0];

  const customBgStyle = chatCustomization.customWallpaperUrl
    ? {
        backgroundImage: `url(${chatCustomization.customWallpaperUrl})`,
        backgroundSize: "cover",
        backgroundPosition: "center"
      }
    : undefined;

  return (
    <div
      className={`flex flex-col h-full relative transition-all duration-200 overflow-hidden ${
        chatCustomization.customWallpaperUrl ? "" : selectedWallpaper.bgClass
      }`}
      style={{ ...auraVars(activeParticipant.displayName), ...customBgStyle }}
    >
      {/* The chat glows in the other person's colours */}
      {!chatCustomization.customWallpaperUrl && selectedWallpaper.id === "none" && (
        <div className="aura-backdrop absolute inset-0 pointer-events-none" />
      )}

      {/* Background tint overlay for readability */}
      {chatCustomization.customWallpaperUrl && (
        <div className="absolute inset-0 bg-white/40 dark:bg-black/60 pointer-events-none z-0" />
      )}

      {/* Chat Top Header */}
      <div className="relative z-20">
        {selectedIds.length > 0 ? <SelectionBar /> : (
          <ChatHeader
            participant={activeParticipant}
            onBack={onBack}
            onToggleThemeCustomizer={() => setShowCustomizer(true)}
          />
        )}
        <RoomBanner convId={activeConversation.id} />
        <PinBar convId={activeConversation.id} />
      </div>

      {/* Message Stream */}
      <div className="relative flex-1 flex flex-col overflow-hidden">
        <MessageList
          messages={activeConversation.messages}
          participant={activeParticipant}
          customBubbleColor={chatCustomization.bubbleColor}
          onTimer={mayTime ? () => setShowTimer(true) : undefined}
          onPickIcebreaker={(text) => setDraft({ text, nonce: Date.now() })}
        />
      </div>

      {/* Bottom Message Input Bar */}
      <div className="relative z-20">
        {blocked || quiet ? (
          <div className="px-4 py-4 bg-light-surface/85 dark:bg-dark-sidebar/80 backdrop-blur-xl border-t border-light-border/60 dark:border-dark-border/60 text-center text-sm text-light-muted dark:text-dark-muted" style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}>
            {quiet ? (activeConversation.kind === "channel" ? "Only the channel's admins can post. You can react." : "Only admins can send messages here") : (
              <button type="button" className="font-semibold text-primary dark:text-secondary" onClick={() => blockPerson(activeParticipant.id, false).catch((err) => toast(err.message))}>You blocked {activeParticipant.displayName}. Tap to unblock</button>
            )}
          </div>
        ) : <MessageInput key={activeConversation.id} conversationId={activeConversation.id} draft={draft} />}
      </div>

      {showTimer && <TimerSheet conv={activeConversation} onClose={() => setShowTimer(false)} />}

      {/* Theme & Wallpaper Customizer Modal */}
      <ChatCustomizerModal
        isOpen={showCustomizer}
        onClose={() => setShowCustomizer(false)}
      />
    </div>
  );
};

export default Chat;
