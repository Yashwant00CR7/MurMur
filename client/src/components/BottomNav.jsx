// client/src/components/BottomNav.jsx
import React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { MessageSquare, Users, Compass, UserPlus, User } from "lucide-react";
import { useChat } from "../context/ChatContext";
import { haptic } from "../utils/haptics";
import { triggerRipple } from "../utils/ripple";

const BottomNav = () => {
  const { friendRequests, conversations } = useChat();
  const location = useLocation();
  const navigate = useNavigate();

  const totalUnread = conversations.reduce((acc, c) => acc + (c.unreadCount || 0), 0);
  const pendingRequests = friendRequests.length;

  const isChatsActive =
    location.pathname === "/dashboard" || location.pathname.startsWith("/dashboard/chat");

  const tabs = [
    { to: "/dashboard",          active: isChatsActive,                                        icon: MessageSquare, label: "Chats",    badge: totalUnread     },
    { to: "/dashboard/friends",  active: location.pathname === "/dashboard/friends",           icon: Users,         label: "Friends",  badge: 0               },
    { to: "/dashboard/discover", active: location.pathname === "/dashboard/discover",          icon: Compass,       label: "Discover", badge: 0               },
    { to: "/dashboard/requests", active: location.pathname === "/dashboard/requests",          icon: UserPlus,      label: "Requests", badge: pendingRequests },
    {
      to: "/dashboard/profile",
      active:
        location.pathname === "/dashboard/profile" ||
        location.pathname === "/dashboard/settings" ||
        location.pathname === "/dashboard/calls",
      icon: User,
      label: "Profile",
      badge: 0
    },
  ];

  const handleTabPress = (e, to, isActive) => {
    triggerRipple(e);
    haptic.light();
    if (isActive && location.pathname === to) {
      // Tap active tab to scroll to top (native Android/social app behavior)
      const scrollable = document.querySelector("main") || document.querySelector(".overflow-y-auto");
      scrollable?.scrollTo?.({ top: 0, behavior: "smooth" });
      return;
    }
    // Keep /dashboard as root history entry so Back from sub-tabs returns to Chats
    const shouldReplace = to !== "/dashboard" && location.pathname !== "/dashboard";
    navigate(to, { replace: shouldReplace });
  };

  return (
    <nav
      aria-label="Primary navigation"
      className="md:hidden fixed left-3 right-3 z-40 h-16 px-1.5 rounded-full bg-light-surface/90 dark:bg-dark-surface/90 backdrop-blur-xl border border-light-border/70 dark:border-dark-border flex items-center shadow-[0_10px_30px_rgba(10,9,19,0.28)]"
      style={{ bottom: "calc(12px + env(safe-area-inset-bottom, 0px))" }}
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = tab.active;
        return (
          <button
            key={tab.to}
            type="button"
            aria-label={tab.label}
            onClick={(e) => handleTabPress(e, tab.to, isActive)}
            aria-current={isActive ? "page" : undefined}
            className={`ripple-surface h-[52px] rounded-full flex items-center justify-center ${tab.badge > 0 ? "gap-4" : "gap-2"} transition-[flex-grow] duration-300 ${
              isActive ? "dusk-fill flex-[1.9]" : "flex-1 text-light-muted dark:text-dark-muted"
            }`}
          >
            <span className="relative">
              <Icon className="w-[22px] h-[22px]" strokeWidth={isActive ? 2.3 : 1.9} />
              {tab.badge > 0 && (
                <span className={`absolute -top-2 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center leading-none ${
                  isActive ? "bg-white text-[#3B2A8C]" : "bg-[#FFB23E] text-[#2A1A00]"
                }`}>
                  {tab.badge > 99 ? "99+" : tab.badge}
                </span>
              )}
            </span>
            {isActive && <span className="text-[13px] font-semibold">{tab.label}</span>}
          </button>
        );
      })}
    </nav>
  );
};

export default BottomNav;
