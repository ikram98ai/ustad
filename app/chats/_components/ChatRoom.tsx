"use client";
import { Avatar } from "@radix-ui/themes";
import cn from "classnames";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { FaArrowLeft, FaPaperPlane } from "react-icons/fa6";
import { getSocket } from "../socket";
import { ChatMessage, ChatUser } from "../types";

interface Props {
  chatId: string;
  currentUserId: string;
  otherUser: ChatUser;
  initialMessages: ChatMessage[];
}

interface SendAck {
  ok: boolean;
  message?: ChatMessage;
  error?: string;
}

const formatTime = (at: string | Date) =>
  new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const dayLabel = (at: string | Date) => {
  const date = new Date(at);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString([], {
    day: "numeric",
    month: "short",
    year:
      date.getFullYear() === today.getFullYear() ? undefined : "numeric",
  });
};

const ChatRoom = ({
  chatId,
  currentUserId,
  otherUser,
  initialMessages,
}: Props) => {
  const [messages, setMessages] = useState(initialMessages);
  const [text, setText] = useState("");
  const [isConnected, setConnected] = useState(false);
  const [isOnline, setOnline] = useState(false);
  const [isTyping, setTyping] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined
  );

  const appendMessage = useCallback(
    (message: ChatMessage) =>
      setMessages((prev) =>
        prev.some((m) => m.id === message.id) ? prev : [...prev, message]
      ),
    []
  );

  useEffect(() => {
    const socket = getSocket();

    const join = () => {
      setConnected(true);
      socket.emit(
        "chat:join",
        chatId,
        (res: { ok: boolean; online?: boolean }) => {
          if (res?.ok) setOnline(!!res.online);
        }
      );
    };
    const onDisconnect = () => setConnected(false);
    const onMessage = (message: ChatMessage) => {
      if (message.chatId === chatId) appendMessage(message);
    };
    const onTyping = (payload: { userId: string; isTyping: boolean }) => {
      if (payload.userId === otherUser.id) setTyping(payload.isTyping);
    };
    const onPresence = (payload: { userId: string; online: boolean }) => {
      if (payload.userId !== otherUser.id) return;
      setOnline(payload.online);
      if (!payload.online) setTyping(false);
    };

    socket.on("connect", join);
    socket.on("disconnect", onDisconnect);
    socket.on("message:new", onMessage);
    socket.on("chat:typing", onTyping);
    socket.on("presence:update", onPresence);
    if (socket.connected) join();

    return () => {
      socket.emit("chat:leave", chatId);
      socket.off("connect", join);
      socket.off("disconnect", onDisconnect);
      socket.off("message:new", onMessage);
      socket.off("chat:typing", onTyping);
      socket.off("presence:update", onPresence);
    };
  }, [chatId, otherUser.id, appendMessage]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, isTyping]);

  const emitTyping = () => {
    const socket = getSocket();
    socket.emit("chat:typing", { chatId, isTyping: true });
    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(
      () => socket.emit("chat:typing", { chatId, isTyping: false }),
      1500
    );
  };

  const sendMessage = (e: FormEvent) => {
    e.preventDefault();
    const messageText = text.trim();
    if (!messageText || !isConnected) return;

    const socket = getSocket();
    clearTimeout(typingTimeoutRef.current);
    socket.emit("chat:typing", { chatId, isTyping: false });
    socket.emit(
      "message:send",
      { chatId, text: messageText },
      (res: SendAck) => {
        if (res?.ok && res.message) appendMessage(res.message);
        else {
          toast.error(res?.error || "Could not send the message.");
          // Give the text back, unless they have started on the next message.
          setText((current) => current || messageText);
        }
      }
    );
    setText("");
  };

  const statusText = !isConnected
    ? "Connecting…"
    : isTyping
    ? "Typing…"
    : isOnline
    ? "Online"
    : "Offline";

  return (
    <div className="mx-auto flex h-full w-full max-w-3xl flex-col gap-3">
      {/* Header */}
      <div className="flex shrink-0 items-center gap-3 rounded-2xl bg-softer px-3 py-2.5">
        <Link
          href="/chats"
          aria-label="Back to chats"
          className="icon-button bg-transparent!"
        >
          <FaArrowLeft size={14} />
        </Link>
        <div className="relative shrink-0">
          <Avatar
            src={otherUser.image ?? undefined}
            fallback={otherUser.name?.[0] ?? "?"}
            size="3"
            radius="full"
            referrerPolicy="no-referrer"
          />
          <span
            className={cn(
              "absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-softer",
              isOnline ? "bg-ink" : "bg-mute"
            )}
          />
        </div>
        <div className="min-w-0">
          <p className="truncate font-medium leading-tight">
            {otherUser.name ?? "Ustad user"}
          </p>
          <p
            className={cn(
              "text-xs",
              isTyping || isOnline ? "font-medium text-ink" : "text-body"
            )}
          >
            {statusText}
          </p>
        </div>
      </div>

      {/* Thread */}
      <div className="min-h-0 flex-1 overflow-y-auto px-1 py-2">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <span className="text-3xl">👋</span>
            <p className="font-medium">Say salam to start</p>
            <p className="max-w-xs text-sm text-body">
              Introduce yourself and describe the job. Rates and details are
              easier to agree on in chat.
            </p>
          </div>
        )}
        {messages.map((message, index) => {
          const isMine = message.senderId === currentUserId;
          const showDay =
            index === 0 ||
            dayLabel(messages[index - 1].at) !== dayLabel(message.at);
          return (
            <div key={message.id}>
              {showDay && (
                <div className="my-4 flex items-center gap-3 first:mt-0">
                  <div className="h-px flex-1 bg-pressed" />
                  <span className="text-xs text-body">
                    {dayLabel(message.at)}
                  </span>
                  <div className="h-px flex-1 bg-pressed" />
                </div>
              )}
              <div className={cn(
                  "flex flex-col gap-1 py-1",
                  isMine ? "items-end" : "items-start"
                )}>
                <div
                  className={cn(
                    "max-w-[85%] wrap-anywhere rounded-2xl px-4 py-2.5",
                    isMine
                      ? "bg-ink text-on-ink"
                      : "bg-soft text-ink"
                  )}
                >
                  {message.text}
                </div>
                <time className="text-xs text-body">
                  {formatTime(message.at)}
                </time>
              </div>
            </div>
          );
        })}
        {isTyping && (
          <div className="w-fit rounded-2xl bg-soft px-4 py-2.5">
            <span className="loading loading-dots loading-sm" />
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form onSubmit={sendMessage} className="flex shrink-0 items-center gap-2">
        <div className="flex h-13 flex-1 items-center rounded-lg bg-softer px-4 focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-ink">
          <input
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              emitTyping();
            }}
            placeholder={
              isConnected ? "Type a message…" : "Connecting…"
            }
            className="w-full bg-transparent outline-none placeholder:text-body"
          />
        </div>
        <button
          type="submit"
          aria-label="Send message"
          disabled={!isConnected || !text.trim()}
          className="icon-button bg-ink! text-on-ink! transition hover:bg-ink-soft! disabled:opacity-40"
        >
          <FaPaperPlane size={15} className="-translate-x-px" />
        </button>
      </form>
    </div>
  );
};

export default ChatRoom;
