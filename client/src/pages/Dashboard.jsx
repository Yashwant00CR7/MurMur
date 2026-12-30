// client/src/pages/Dashboard.jsx
import React, { useEffect, useState } from "react";
import JoinSheet from "../components/groups/JoinSheet";
import { JoinCallSheet } from "../components/CallLinkSheet";
import ShareTarget from "../components/ShareTarget";
import { StatusProvider } from "../context/StatusContext";
import { Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import Sidebar from "../components/Sidebar";
import BottomNav from "../components/BottomNav";
import ConversationList from "../components/ConversationList";
import Chat from "./Chat";
import { ChatProvider, useChat } from "../context/ChatContext";
import { useAuth } from "../context/AuthContext";
import { useSwipeBack } from "../hooks/useSwipeBack";
import { useTabSwipe } from "../hooks/useTabSwipe";
import { consumeOverlayForNavigate } from "../hooks/useBackClose";

const DashboardContent = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { conversationId: routeConvId } = useParams();
  const { selectConversation } = useChat();

  // Notification taps open /dashboard/chat?conv=<id>
  // Keep /dashboard underneath in history so mobile Back returns to Inbox.
  const convParam = new URLSearchParams(location.search).get("conv");
  useEffect(() => {
    if (!convParam || !/^[0-9a-f]{24}$/.test(convParam)) return;
    window.history.replaceState(null, "", "/dashboard");
    navigate(`/dashboard/chat/${convParam}`, { state: { hasInboxBelow: true } });
  }, [convParam, navigate]);

  // Keep activeConversationId driven strictly by URL route param so there are no state/URL races.
  useEffect(() => {
    if (routeConvId) {
      if (!location.state?.hasInboxBelow && window.history.length <= 2) {
        const target = `${location.pathname}${location.search}`;
        window.history.replaceState(null, "", "/dashboard");
        navigate(target, { state: { hasInboxBelow: true } });
        return;
      }
      selectConversation(routeConvId);
    } else if (location.pathname === "/dashboard" || location.pathname === "/dashboard/chat") {
      selectConversation(null);
    }
  }, [routeConvId, location.pathname, location.search, location.state?.hasInboxBelow, navigate, selectConversation]);

  const isChatRoute =
    location.pathname === "/dashboard" ||
    location.pathname === "/dashboard/chat" ||
    location.pathname.startsWith("/dashboard/chat/");

  const mobileShowChat = Boolean(routeConvId);

  const handleSelectChat = (convId) => {
    if (!convId) return;
    navigate(`/dashboard/chat/${convId}`, { state: { hasInboxBelow: true } });
  };

  const handleBackToInbox = () => {
    if (location.state?.hasInboxBelow && window.history.length > 1) {
      navigate(-1);
    } else {
      navigate("/dashboard", { replace: true });
    }
  };

  // Any part of the app can open a chat; a chat can also end (left or removed from a group)
  useEffect(() => {
    const open = (e) => {
      const replace = consumeOverlayForNavigate();
      navigate(`/dashboard/chat/${e.detail}`, { replace, state: { hasInboxBelow: true } });
    };
    const gone = (e) => {
      if (e.detail !== routeConvId) return;
      consumeOverlayForNavigate();
      navigate("/dashboard", { replace: true });
    };
    window.addEventListener("murmur-open-chat", open);
    window.addEventListener("murmur-chat-gone", gone);
    return () => { window.removeEventListener("murmur-open-chat", open); window.removeEventListener("murmur-chat-gone", gone); };
  }, [navigate, routeConvId]);

  // An invite or call link that was opened, maybe before signing in
  const [link, setLink] = useState(null);
  useEffect(() => {
    const take = () => {
      const saved = sessionStorage.getItem("murmur-link");
      if (!saved) return;
      sessionStorage.removeItem("murmur-link");
      setLink(JSON.parse(saved));
    };
    take();
    window.addEventListener("murmur-link", take);
    return () => window.removeEventListener("murmur-link", take);
  }, [location.key]);

  const swipeBack = useSwipeBack({
    enabled: mobileShowChat,
    onBack: handleBackToInbox,
  });

  const tabSwipe = useTabSwipe({
    enabled: !mobileShowChat,
    pathname: location.pathname,
    onNavigate: navigate,
  });

  return (
    <div
      className="flex h-[100dvh] w-screen overflow-hidden bg-light-bg dark:bg-dark-bg"
      {...tabSwipe.handlers}
    >
      {/* Desktop sidebar — hidden on mobile */}
      <div className="hidden md:flex">
        <Sidebar />
      </div>

      {/* Main content */}
      {isChatRoute ? (
        <div className="flex-1 flex h-full min-w-0 overflow-hidden">
          {/* Conversation list — full width on mobile, fixed rail on desktop */}
          <div
            className={`
              w-full md:w-80 lg:w-96 flex-shrink-0 h-full
              ${mobileShowChat ? "hidden md:flex" : "flex flex-col"}
            `}
          >
            <ConversationList onSelectChat={handleSelectChat} />
          </div>

          {/* Active chat — full screen on mobile, flex-1 on desktop */}
          <div
            key={mobileShowChat ? routeConvId : "desktop-chat"}
            {...(mobileShowChat ? swipeBack.handlers : {})}
            style={mobileShowChat ? swipeBack.containerStyle : undefined}
            className={`
              h-full min-w-0 overflow-hidden flex-1
              ${mobileShowChat ? "flex flex-col animate-android-slide-in" : "hidden md:flex md:flex-col"}
            `}
          >
            <div className="flex flex-col h-full min-h-0">
              <Chat onBack={handleBackToInbox} />
            </div>
          </div>
        </div>
      ) : (
        /* Sub-pages: Friends, Discover, Requests, Profile, Settings */
        <main
          className="flex-1 h-full overflow-y-auto md:pb-0"
          style={{ paddingBottom: "calc(92px + env(safe-area-inset-bottom, 0px))" }}
        >
          <div key={location.pathname} className="animate-android-page min-h-full">
            <Outlet />
          </div>
        </main>
      )}

      {/* Mobile bottom tab bar */}
      {!mobileShowChat && <BottomNav />}

      {link?.kind === "join" && <JoinSheet key={link.code} code={link.code} onClose={() => setLink(null)} />}
      {link?.kind === "call" && <JoinCallSheet key={link.code} code={link.code} onClose={() => setLink(null)} />}
      <ShareTarget />
    </div>
  );
};

const Dashboard = () => {
  const { authUser } = useAuth();
  return (
    <ChatProvider initialUser={authUser}>
      <StatusProvider>
        <DashboardContent />
      </StatusProvider>
    </ChatProvider>
  );
};

export default Dashboard;
