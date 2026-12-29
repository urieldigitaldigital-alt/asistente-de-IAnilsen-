"use client";

import { ArrowLeftIcon, ChatsCircleIcon, PauseCircleIcon, PaperPlaneRightIcon, PlayCircleIcon, PlusCircleIcon, XIcon } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";

import {
  sendWhatsappReplyAction,
  startWhatsappConversationAction,
  toggleWhatsappBotPausedAction,
  updateWhatsappInterestAction,
  updateWhatsappStatusAction,
} from "@/actions/whatsapp";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Input, Label } from "@/components/ui/Input";
import { createClient } from "@/lib/supabase/client";
import type {
  LeadInterestLevel,
  WhatsappConversationStatus,
  WhatsappMessage,
  WhatsappSession,
  WhatsappSessionCategory,
} from "@/types/database";

const STATUS_CONFIG: Record<WhatsappConversationStatus, { label: string; tone: "neutral" | "warning" | "success" }> = {
  active: { label: "Activa", tone: "neutral" },
  needs_follow_up: { label: "Necesita seguimiento", tone: "warning" },
  resolved: { label: "Resuelta", tone: "success" },
};

const INTEREST_CONFIG: Record<LeadInterestLevel, { label: string; tone: "neutral" | "success" | "danger" }> = {
  sin_evaluar: { label: "Sin evaluar", tone: "neutral" },
  interesado: { label: "Interesado", tone: "success" },
  no_interesado: { label: "No interesado", tone: "danger" },
};

type InboxFilter = "all" | "interesado" | "no_interesado" | "con_seguimiento" | WhatsappSessionCategory;

const FILTER_TABS: { value: InboxFilter; label: string }[] = [
  { value: "all", label: "Todas" },
  { value: "pago_rechazado", label: "Pagos rechazados" },
  { value: "compra_mayorista", label: "Mayoristas" },
  { value: "retraso_pedido", label: "Retrasos de pedido" },
  { value: "interesado", label: "Interesados" },
  { value: "no_interesado", label: "No interesados" },
  { value: "con_seguimiento", label: "Con seguimiento" },
];

const CATEGORY_LABEL: Record<WhatsappSessionCategory, string> = {
  pago_rechazado: "Pago rechazado",
  compra_mayorista: "Mayorista",
  retraso_pedido: "Retraso de pedido",
};

const ROLE_LABEL: Record<WhatsappMessage["role"], string> = {
  customer: "Cliente",
  assistant: "Asistente",
  business: "Vos",
};

function formatTime(iso: string, timeZone: string): string {
  const date = new Date(iso);
  const isToday = new Date().toDateString() === date.toDateString();
  return isToday
    ? new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit", timeZone }).format(date)
    : new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", timeZone }).format(date);
}

function formatBubbleTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit", timeZone }).format(new Date(iso));
}

function initialOf(name: string): string {
  return name.trim().charAt(0).toUpperCase() || "?";
}

function Avatar({ label, size = "md" }: { label: string; size?: "sm" | "md" }) {
  const dimensions = size === "sm" ? "h-9 w-9 text-sm" : "h-10 w-10 text-base";
  return (
    <div
      className={`flex ${dimensions} shrink-0 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground`}
    >
      {initialOf(label)}
    </div>
  );
}

export function WhatsAppInbox({
  clinicId,
  timeZone,
  initialConversations,
  isNewPatientBySession = {},
}: {
  clinicId: string;
  timeZone: string;
  initialConversations: WhatsappSession[];
  /** Si la conversación ya tuvo una cita agendada, si el cliente se identificó como nuevo o no — para diferenciar cada contacto en el listado. */
  isNewPatientBySession?: Record<string, boolean>;
}) {
  const [conversations, setConversations] = useState<WhatsappSession[]>(initialConversations);
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(initialConversations[0]?.id ?? null);
  const [messages, setMessages] = useState<WhatsappMessage[]>([]);
  const [isPending, startTransition] = useTransition();
  const [replyText, setReplyText] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);
  const [isSending, startSending] = useTransition();
  const [isNewChatOpen, setIsNewChatOpen] = useState(false);
  const [newChatPhone, setNewChatPhone] = useState("");
  const [newChatName, setNewChatName] = useState("");
  const [newChatMessage, setNewChatMessage] = useState("");
  const [newChatError, setNewChatError] = useState<string | null>(null);
  const [isStartingChat, startChat] = useTransition();
  const bottomRef = useRef<HTMLDivElement>(null);

  const supabase = useMemo(() => createClient(), []);

  // Escucha nuevas conversaciones / cambios de estado o de último mensaje, en vivo.
  useEffect(() => {
    const channel = supabase
      .channel(`whatsapp_sessions_${clinicId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "whatsapp_sessions", filter: `clinic_id=eq.${clinicId}` },
        (payload) => {
          const row = payload.new as WhatsappSession | undefined;
          if (!row?.id) return;
          setConversations((prev) => {
            const withoutRow = prev.filter((c) => c.id !== row.id);
            return [row, ...withoutRow].sort(
              (a, b) => new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime()
            );
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase, clinicId]);

  // Trae los mensajes de la conversación seleccionada y escucha los nuevos en vivo.
  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    supabase
      .from("whatsapp_messages")
      .select("*")
      .eq("session_id", selectedId)
      .order("created_at", { ascending: true })
      .then(({ data }) => {
        if (!cancelled) setMessages(data ?? []);
      });

    const channel = supabase
      .channel(`whatsapp_messages_${selectedId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "whatsapp_messages", filter: `session_id=eq.${selectedId}` },
        (payload) => {
          const row = payload.new as WhatsappMessage;
          setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, row]));
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [supabase, selectedId]);

  // Baja al último mensaje cuando cambia la conversación o llega uno nuevo.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [selectedId, messages.length]);

  useEffect(() => {
    setReplyText("");
    setSendError(null);
  }, [selectedId]);

  const selected = conversations.find((c) => c.id === selectedId) ?? null;

  const handleStatusChange = (status: WhatsappConversationStatus) => {
    if (!selectedId) return;
    setConversations((prev) => prev.map((c) => (c.id === selectedId ? { ...c, status } : c)));
    startTransition(() => {
      updateWhatsappStatusAction(selectedId, status);
    });
  };

  const handleInterestChange = (interestLevel: LeadInterestLevel) => {
    if (!selectedId) return;
    setConversations((prev) => prev.map((c) => (c.id === selectedId ? { ...c, interest_level: interestLevel } : c)));
    startTransition(() => {
      updateWhatsappInterestAction(selectedId, interestLevel);
    });
  };

  const handlePauseToggle = () => {
    if (!selectedId || !selected) return;
    const next = !selected.bot_paused;
    setConversations((prev) => prev.map((c) => (c.id === selectedId ? { ...c, bot_paused: next } : c)));
    startTransition(() => {
      toggleWhatsappBotPausedAction(selectedId, next);
    });
  };

  const handleSend = () => {
    const body = replyText.trim();
    if (!body || !selectedId || isSending) return;
    setSendError(null);
    startSending(async () => {
      const result = await sendWhatsappReplyAction(selectedId, body);
      if (result.error) {
        setSendError(result.error);
        return;
      }
      setReplyText("");
    });
  };

  const handleStartChat = () => {
    const phone = newChatPhone.trim();
    const body = newChatMessage.trim();
    if (!phone || !body || isStartingChat) return;
    setNewChatError(null);
    startChat(async () => {
      const result = await startWhatsappConversationAction(phone, newChatName.trim(), body);
      if (result.error) {
        setNewChatError(result.error);
        return;
      }
      if (result.sessionId) setSelectedId(result.sessionId);
      setIsNewChatOpen(false);
      setNewChatPhone("");
      setNewChatName("");
      setNewChatMessage("");
    });
  };

  const newChatPanel = isNewChatOpen ? (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-sm rounded-xl border border-border bg-surface p-4 shadow-lg">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Nuevo chat</h2>
          <button
            type="button"
            onClick={() => setIsNewChatOpen(false)}
            className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/5"
            aria-label="Cerrar"
          >
            <XIcon size={16} />
          </button>
        </div>
        <p className="mb-3 text-xs text-muted">
          Escribile primero a un número que todavía no te contactó por WhatsApp. Si no tenés una plantilla aprobada
          por Meta para este caso, es probable que el envío sea rechazado.
        </p>
        <div className="space-y-3">
          <div>
            <Label htmlFor="new_chat_phone">Número (con código de país)</Label>
            <Input
              id="new_chat_phone"
              type="text"
              placeholder="+5491122334455"
              value={newChatPhone}
              onChange={(e) => setNewChatPhone(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="new_chat_name">Nombre (opcional)</Label>
            <Input
              id="new_chat_name"
              type="text"
              placeholder="María"
              value={newChatName}
              onChange={(e) => setNewChatName(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="new_chat_message">Mensaje</Label>
            <textarea
              id="new_chat_message"
              value={newChatMessage}
              onChange={(e) => setNewChatMessage(e.target.value)}
              rows={4}
              placeholder="Escribí el mensaje que querés mandarle"
              className="w-full resize-none rounded-lg border border-border bg-surface px-3 py-2 text-sm placeholder:text-muted focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          {newChatError ? <p className="text-xs text-danger">{newChatError}</p> : null}
          <Button
            type="button"
            onClick={handleStartChat}
            disabled={isStartingChat || !newChatPhone.trim() || !newChatMessage.trim()}
            className="w-full"
          >
            {isStartingChat ? "Enviando…" : "Enviar"}
          </Button>
        </div>
      </div>
    </div>
  ) : null;

  const newChatButton = (
    <button
      type="button"
      onClick={() => setIsNewChatOpen(true)}
      className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-medium text-muted hover:bg-black/5 dark:hover:bg-white/5"
    >
      <PlusCircleIcon size={14} weight="fill" />
      Nuevo chat
    </button>
  );

  if (conversations.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <div className="flex justify-end">{newChatButton}</div>
        <EmptyState
          icon={ChatsCircleIcon}
          title="Todavía no hay conversaciones de WhatsApp"
          description={'En cuanto un cliente te escriba, la conversación va a aparecer acá en vivo — o escribile vos primero con "Nuevo chat".'}
        />
        {newChatPanel}
      </div>
    );
  }

  const filteredConversations = conversations.filter((c) => {
    switch (filter) {
      case "interesado":
        return c.interest_level === "interesado";
      case "no_interesado":
        return c.interest_level === "no_interesado";
      case "con_seguimiento":
        return c.followed_up_at !== null;
      case "pago_rechazado":
      case "compra_mayorista":
      case "retraso_pedido":
        return c.category === filter;
      default:
        return true;
    }
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap gap-1.5">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setFilter(tab.value)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                filter === tab.value
                  ? "bg-primary text-primary-foreground"
                  : "border border-border text-muted hover:bg-black/5 dark:hover:bg-white/5"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {newChatButton}
      </div>
      {newChatPanel}

      <div className="flex min-h-0 flex-1 overflow-hidden rounded-xl border border-border bg-surface">
        <div
          className={`w-full shrink-0 overflow-y-auto border-border md:block md:max-w-xs md:border-r ${
            selectedId ? "hidden" : "block"
          }`}
        >
          {filteredConversations.length === 0 ? (
            <p className="p-4 text-sm text-muted">No hay conversaciones en este filtro.</p>
          ) : (
            filteredConversations.map((conversation) => {
              const config = STATUS_CONFIG[conversation.status];
              const interest = INTEREST_CONFIG[conversation.interest_level];
              const active = conversation.id === selectedId;
              const label = conversation.customer_name || conversation.customer_phone;
              const isNewPatient = isNewPatientBySession[conversation.id];
              return (
                <button
                  key={conversation.id}
                  type="button"
                  onClick={() => setSelectedId(conversation.id)}
                  className={`flex w-full items-center gap-3 border-b border-border px-4 py-3 text-left text-sm ${
                    active ? "bg-primary/10" : "hover:bg-black/5 dark:hover:bg-white/5"
                  }`}
                >
                  <Avatar label={label} />
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{label}</span>
                      <span className="shrink-0 text-xs text-muted">{formatTime(conversation.last_message_at, timeZone)}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={config.tone}>{config.label}</Badge>
                      {conversation.bot_paused && <Badge tone="warning">Pausado</Badge>}
                      {conversation.category && <Badge tone="neutral">{CATEGORY_LABEL[conversation.category]}</Badge>}
                      {conversation.interest_level !== "sin_evaluar" && <Badge tone={interest.tone}>{interest.label}</Badge>}
                      {conversation.followed_up_at && <Badge tone="neutral">Seguimiento enviado</Badge>}
                      {isNewPatient !== undefined && (
                        <Badge tone={isNewPatient ? "success" : "neutral"}>
                          {isNewPatient ? "Cliente nuevo" : "Cliente existente"}
                        </Badge>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

      <div className={`min-w-0 flex-1 flex-col ${selectedId ? "flex" : "hidden md:flex"}`}>
        {selected ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-4 py-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  className="-ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/5 md:hidden"
                  aria-label="Volver a la lista"
                >
                  <ArrowLeftIcon size={18} />
                </button>
                <Avatar label={selected.customer_name || selected.customer_phone} size="sm" />
                <div>
                  <p className="text-sm font-semibold">{selected.customer_name || selected.customer_phone}</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-xs text-muted">{selected.customer_phone}</p>
                    {selected.category && <Badge tone="neutral">{CATEGORY_LABEL[selected.category]}</Badge>}
                    {isNewPatientBySession[selected.id] !== undefined && (
                      <Badge tone={isNewPatientBySession[selected.id] ? "success" : "neutral"}>
                        {isNewPatientBySession[selected.id] ? "Cliente nuevo" : "Cliente existente"}
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePauseToggle}
                  disabled={isPending}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors ${
                    selected.bot_paused
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted hover:bg-black/5 dark:hover:bg-white/5"
                  }`}
                >
                  {selected.bot_paused ? <PlayCircleIcon size={16} weight="fill" /> : <PauseCircleIcon size={16} weight="fill" />}
                  {selected.bot_paused ? "Reanudar bot" : "Pausar bot"}
                </button>
                <select
                  value={selected.interest_level}
                  disabled={isPending}
                  onChange={(e) => handleInterestChange(e.target.value as LeadInterestLevel)}
                  className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  {Object.entries(INTEREST_CONFIG).map(([value, { label }]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <select
                  value={selected.status}
                  disabled={isPending}
                  onChange={(e) => handleStatusChange(e.target.value as WhatsappConversationStatus)}
                  className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                >
                  {Object.entries(STATUS_CONFIG).map(([value, { label }]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto bg-[#e5ddd5] p-4 dark:bg-[#0b141a]">
              {messages.map((message) => {
                const outgoing = message.role !== "customer";
                return (
                  <div key={message.id} className={`flex ${outgoing ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[75%] rounded-lg px-3 py-1.5 text-sm shadow-sm ${
                        outgoing
                          ? "rounded-tr-none bg-[#d9fdd3] text-[#111b21] dark:bg-[#005c4b] dark:text-[#e9edef]"
                          : "rounded-tl-none bg-white text-[#111b21] dark:bg-[#1f2c34] dark:text-[#e9edef]"
                      }`}
                    >
                      {message.role === "business" ? (
                        <p className="mb-0.5 text-[11px] font-semibold text-primary">{ROLE_LABEL[message.role]}</p>
                      ) : null}
                      <p className="whitespace-pre-wrap break-words">{message.body}</p>
                      <p className="mt-0.5 text-right text-[10px] opacity-60">{formatBubbleTime(message.created_at, timeZone)}</p>
                    </div>
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>

            <div className="border-t border-border bg-surface p-3">
              {sendError ? <p className="mb-2 text-xs text-danger">{sendError}</p> : null}
              <div className="flex items-end gap-2">
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      handleSend();
                    }
                  }}
                  disabled={isSending}
                  rows={1}
                  placeholder="Escribí un mensaje"
                  className="max-h-32 flex-1 resize-none rounded-2xl border border-border bg-background px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary"
                />
                <button
                  type="button"
                  onClick={handleSend}
                  disabled={isSending || !replyText.trim()}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition disabled:opacity-40"
                  aria-label="Enviar mensaje"
                >
                  <PaperPlaneRightIcon size={18} weight="fill" />
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted">
            Elegí una conversación de la izquierda.
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
