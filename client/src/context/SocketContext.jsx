// client/src/context/SocketContext.jsx
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { useAuth } from "./AuthContext";

const SocketContext = createContext();

// When VITE_SOCKET_URL / VITE_API_URL are set use them; otherwise connect to
// the same origin so Vite's /socket.io proxy works for LAN / phone testing.
const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  (import.meta.env.VITE_API_URL
    ? import.meta.env.VITE_API_URL.replace(/\/api\/?$/, "")
    : window.location.origin);

export const SocketProvider = ({ children }) => {
  const { isAuthenticated } = useAuth();
  const socketRef = useRef(null);
  const keepAliveReasonsRef = useRef(new Set());
  const hideTimerRef = useRef(null);
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState(new Set());

  const setKeepAlive = useCallback((reason, active) => {
    const reasons = keepAliveReasonsRef.current;
    if (active) {
      reasons.add(reason);
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      const instance = socketRef.current;
      if (instance && !instance.connected && navigator.onLine) {
        instance.connect();
      }
    } else {
      reasons.delete(reason);
      if (
        reasons.size === 0 &&
        document.visibilityState === "hidden" &&
        socketRef.current?.connected
      ) {
        socketRef.current.disconnect();
      }
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      // Clean up if user logs out
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      keepAliveReasonsRef.current.clear();
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setSocket(null);
        setIsConnected(false);
        setOnlineUserIds(new Set());
      }
      return;
    }

    const token = localStorage.getItem("murmur-token");
    if (!token) return;

    // Only keep Socket.IO open while the app is visible (or a call is active).
    // When hidden, disconnect cleanly so the server treats the device as offline
    // and delivers Web Push notifications immediately on incoming messages/calls.
    const isVisible = () => document.visibilityState === "visible";

    // Keep retrying forever while active (capped backoff): a phone can be offline for minutes
    const instance = io(SOCKET_URL, {
      auth: { token },
      transports: ["websocket", "polling"],
      autoConnect: isVisible() || keepAliveReasonsRef.current.size > 0,
      reconnectionDelay: 1500,
      reconnectionDelayMax: 10000
    });

    instance.on("connect", () => {
      setIsConnected(true);
    });

    instance.on("disconnect", () => {
      setIsConnected(false);
    });

    // The server sends the full list of online friends on every (re)connect
    instance.on("online_users", (ids) => {
      setOnlineUserIds(new Set(Array.isArray(ids) ? ids : []));
    });

    instance.on("user_online", (userId) => {
      setOnlineUserIds((prev) => new Set([...prev, userId]));
    });

    instance.on("user_offline", (userId) => {
      setOnlineUserIds((prev) => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
    });

    socketRef.current = instance;
    setSocket(instance);

    const connectNow = () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      if (!instance.connected && navigator.onLine) {
        instance.connect();
      }
    };

    const scheduleBackgroundDisconnect = () => {
      if (keepAliveReasonsRef.current.size > 0) return;
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
      // Short grace period avoids disconnect/reconnect churn on brief tab switches
      hideTimerRef.current = setTimeout(() => {
        hideTimerRef.current = null;
        if (
          document.visibilityState === "hidden" &&
          keepAliveReasonsRef.current.size === 0 &&
          instance.connected
        ) {
          instance.disconnect();
        }
      }, 1500);
    };

    const onOnline = () => {
      if (isVisible() || keepAliveReasonsRef.current.size > 0) connectNow();
    };

    const onVisible = () => {
      if (isVisible()) {
        connectNow();
      } else {
        scheduleBackgroundDisconnect();
      }
    };

    const onPageHide = () => {
      if (keepAliveReasonsRef.current.size === 0 && instance.connected) {
        instance.disconnect();
      }
    };

    window.addEventListener("online", onOnline);
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      if (hideTimerRef.current) {
        clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      window.removeEventListener("online", onOnline);
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisible);
      instance.disconnect();
      socketRef.current = null;
      setSocket(null);
      setIsConnected(false);
    };
  }, [isAuthenticated]);

  return (
    <SocketContext.Provider value={{ socket, isConnected, onlineUserIds, setKeepAlive }}>
      {children}
    </SocketContext.Provider>
  );
};

export const useSocket = () => {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error("useSocket must be used within SocketProvider");
  return ctx;
};
