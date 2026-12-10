import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiStaffInbox, apiStaffMessages, apiSendStaffMessage, type StaffChatMessage, type StaffConversation } from "../utils/api";

export function AdminSupportInbox() {
  const [conversations, setConversations] = useState<StaffConversation[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [messages, setMessages] = useState<StaffChatMessage[]>([]);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const selected = conversations.find((item) => item.userId === selectedId);

  const refreshInbox = useCallback(async () => {
    const result = await apiStaffInbox();
    setConversations(result.conversations);
    setSelectedId((current) => current && result.conversations.some((item) => item.userId === current) ? current : result.conversations[0]?.userId ?? "");
  }, []);
  const refreshMessages = useCallback(async (userId: string) => {
    if (!userId) { setMessages([]); return; }
    const result = await apiStaffMessages(userId);
    setMessages(result.messages);
  }, []);

  useEffect(() => {
    let active = true;
    void apiStaffInbox().then((result) => { if (active) { setConversations(result.conversations); setSelectedId((current) => current || result.conversations[0]?.userId || ""); } }).catch((e) => { if (active) setError(e instanceof Error ? e.message : "Unable to load support inbox."); });
    const timer = window.setInterval(() => { void apiStaffInbox().then((result) => { if (active) setConversations(result.conversations); }).catch(() => {}); }, 8000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  useEffect(() => {
    if (!selectedId) { setMessages([]); return; }
    let active = true;
    const load = () => void apiStaffMessages(selectedId).then((result) => { if (active) { setMessages(result.messages); setError(""); } }).catch((e) => { if (active) setError(e instanceof Error ? e.message : "Unable to load conversation."); });
    load();
    const timer = window.setInterval(load, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [selectedId]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!selectedId || !body.trim()) return;
    setBusy(true); setError("");
    try { await apiSendStaffMessage(selectedId, body.trim()); setBody(""); await Promise.all([refreshMessages(selectedId), refreshInbox()]); }
    catch (e) { setError(e instanceof Error ? e.message : "Unable to send message."); }
    finally { setBusy(false); }
  }

  return <section className="ac-panel ac-support-inbox">
    <header className="ac-panel-head"><div><h2>Customer support inbox</h2><p>Chat with customers assigned to your account team. Limited Admins only see customers they created.</p></div><button className="ac-explorer-page" onClick={() => void refreshInbox()}>Refresh</button></header>
    {error && <p className="ac-error" role="alert">{error}</p>}
    <div className="ac-inbox-layout">
      <aside className="ac-inbox-list" aria-label="Customer conversations">
        {conversations.map((item) => <button key={item.userId} className={selectedId === item.userId ? "active" : ""} onClick={() => setSelectedId(item.userId)}><strong>{item.first} {item.last}</strong><small>{item.userId}</small><span>{item.lastMessage ? `${item.lastSender === "customer" ? "Customer: " : "You: "}${item.lastMessage}` : "No messages yet · Start a chat"}</span></button>)}
        {!conversations.length && <p className="ac-empty">No customers are assigned to your support scope yet.</p>}
      </aside>
      <div className="ac-inbox-thread">
        {selected ? <><div className="ac-inbox-customer"><strong>{selected.first} {selected.last}</strong><small>{selected.email} · {selected.userId}</small></div>
          <div className="ac-inbox-messages" aria-live="polite">{messages.map((item) => <article key={item.id} className={item.sender === "staff" ? "staff" : "customer"}><small>{item.sender === "staff" ? item.staffName || "Support" : "Customer"} · {new Date(item.createdAt).toLocaleString()}</small><p>{item.body}</p></article>)}{!messages.length && <p className="ac-empty">No messages yet. Send a message to start this conversation.</p>}</div>
          <form className="ac-inbox-compose" onSubmit={send}><label className="sr-only" htmlFor="support-inbox-message">Message customer</label><textarea id="support-inbox-message" value={body} onChange={(event) => setBody(event.target.value)} maxLength={4000} placeholder="Write a secure message…" required /><button className="ac-primary" disabled={busy || !body.trim()}>{busy ? "Sending…" : "Send message"}</button></form>
        </> : <div className="ac-empty">Choose a customer to view or start a conversation.</div>}
      </div>
    </div>
  </section>;
}
