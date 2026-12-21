// Agora's RTC media channel has no concept of a friendly display name for a numeric uid — this
// is a lightweight side channel, modeled on mediaplayer/RoomManager.js, that exists purely to
// track "who's actually in this call" (uid -> name/host) via Supabase Realtime Presence, entirely
// separate from the actual audio/video transport.
import { supabase, isSupabaseConfigured } from '../lib/supabaseClient';

export class CallRoomManager {
  constructor(channelName, uid, userName, isHost) {
    this.channelName = channelName;
    this.uid = uid;
    this.userName = userName;
    this.isHost = isHost;
    this.usingSupabase = isSupabaseConfigured;
    this.channel = null;
    this.listeners = new Set();
    this.messageListeners = new Set();
    this.handleStorageEvent = null;

    this.initChannel();
  }

  emitParticipants(participants) {
    this.listeners.forEach((listener) => {
      try {
        listener(participants);
      } catch (e) {
        console.error('Error notifying call room listener', e);
      }
    });
  }

  handlePresenceSync() {
    const state = this.channel.presenceState();
    const participants = Object.values(state)
      .map((metas) => metas[0])
      .filter(Boolean);
    this.emitParticipants(participants);
  }

  initChannel() {
    // Only the host stamps a start time — everyone else reads it back off the host's own
    // presence/JOIN meta once it reaches them, so every participant's call timer counts up from
    // the same moment instead of each person's own join time (which would drift the longer a
    // meeting runs before someone new joins).
    const meta = { uid: this.uid, name: this.userName, isHost: this.isHost };
    if (this.isHost) meta.startedAt = Date.now();
    this.meta = meta;

    if (this.usingSupabase) {
      this.channel = supabase.channel(`video_call_${this.channelName}`, {
        config: { presence: { key: String(this.uid) }, broadcast: { self: false } },
      });
      this.channel.on('broadcast', { event: 'call_chat' }, ({ payload }) => this.handleIncomingMessage(payload));
      this.channel.on('presence', { event: 'sync' }, () => this.handlePresenceSync());
      this.channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.channel.track(meta);
        }
      });
      return;
    }

    // Fallback (no Supabase configured): same-device/tab-only via BroadcastChannel + storage —
    // still lets a solo caller test the UI; cross-device name sync just won't work.
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        this.channel = new BroadcastChannel(`video_call_${this.channelName}`);
        this.channel.onmessage = (event) => this.handleFallbackMessage(event.data);
        this.channel.postMessage({ type: 'JOIN', meta });
      } catch (e) {
        console.warn('BroadcastChannel not available for call presence fallback', e);
      }
    }

    this.fallbackParticipants = new Map([[this.uid, meta]]);
    this.handleStorageEvent = (e) => {
      if (e.key === `video_call_${this.channelName}` && e.newValue) {
        try {
          this.handleFallbackMessage(JSON.parse(e.newValue));
        } catch {}
      }
    };
    window.addEventListener('storage', this.handleStorageEvent);
    this.emitParticipants([meta]);
  }

  // Updates this client's own presence fields (currently just isScreenSharing) and re-announces
  // it — Supabase's track() re-fires 'sync' for every other client, and the fallback path re-uses
  // the same JOIN message shape a fresh join uses, so both sides pick up the change the same way
  // they'd pick up a name/host change.
  updatePresence(patch) {
    this.meta = { ...this.meta, ...patch };

    if (this.usingSupabase) {
      this.channel?.track(this.meta);
      return;
    }

    this.fallbackParticipants.set(this.uid, this.meta);
    this.emitParticipants(Array.from(this.fallbackParticipants.values()));
    const message = { type: 'JOIN', meta: this.meta };
    if (this.channel) {
      try {
        this.channel.postMessage(message);
      } catch {}
    }
    try {
      localStorage.setItem(`video_call_${this.channelName}`, JSON.stringify(message));
    } catch {}
  }

  handleFallbackMessage(data) {
    if (!data) return;
    // JOIN/LEFT presence messages carry `meta`; anything else (chat) is a generic broadcast
    // envelope from broadcastMessage() below — same localStorage key/BroadcastChannel, dispatched
    // by shape rather than needing a second channel.
    if (data.type === 'JOIN' || data.type === 'LEFT') {
      if (!data.meta) return;
      if (data.type === 'LEFT') {
        this.fallbackParticipants.delete(data.meta.uid);
      } else {
        this.fallbackParticipants.set(data.meta.uid, data.meta);
      }
      this.emitParticipants(Array.from(this.fallbackParticipants.values()));
      return;
    }

    this.handleIncomingMessage(data);
  }

  // Ignores our own echo — Supabase's broadcast is configured with self:false already, but the
  // BroadcastChannel/localStorage fallback has no such option, so this guard is what keeps a
  // sent chat message from also bouncing back into the sender's own message list.
  handleIncomingMessage(data) {
    if (!data || data.senderId === this.uid) return;
    this.emitMessage(data);
  }

  emitMessage(data) {
    this.messageListeners.forEach((listener) => {
      try {
        listener(data);
      } catch (e) {
        console.error('Error notifying call chat listener', e);
      }
    });
  }

  // Generic broadcast envelope for anything beyond presence — currently just chat, following the
  // same { type, payload, senderId, ... } shape mediaplayer/RoomManager.js uses for its own
  // broadcast channel.
  broadcastMessage(type, payload = {}) {
    const message = { type, payload, senderId: this.uid, senderName: this.userName, timestamp: Date.now() };

    if (this.usingSupabase) {
      this.channel?.send({ type: 'broadcast', event: 'call_chat', payload: message });
      return message;
    }

    if (this.channel) {
      try {
        this.channel.postMessage(message);
      } catch {}
    }
    try {
      localStorage.setItem(`video_call_${this.channelName}`, JSON.stringify(message));
    } catch {}
    return message;
  }

  sendChatMessage(text) {
    const msg = {
      id: 'msg_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
      senderId: this.uid,
      senderName: this.userName,
      text,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isHost: this.isHost,
    };
    this.broadcastMessage('CHAT_MESSAGE', { message: msg });
    return msg;
  }

  subscribe(callback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  // Distinct from subscribe() above — that one delivers participant arrays (presence), this one
  // delivers generic { type, payload } events (currently just CHAT_MESSAGE), matching the
  // separation between presence and broadcast in the Supabase channel config itself.
  onMessage(callback) {
    this.messageListeners.add(callback);
    return () => this.messageListeners.delete(callback);
  }

  destroy() {
    if (this.usingSupabase) {
      if (this.channel) {
        this.channel.untrack();
        supabase.removeChannel(this.channel);
      }
      this.listeners.clear();
      this.messageListeners.clear();
      return;
    }

    if (this.channel) {
      try {
        this.channel.postMessage({ type: 'LEFT', meta: { uid: this.uid } });
        this.channel.close();
      } catch {}
    }
    if (this.handleStorageEvent) {
      window.removeEventListener('storage', this.handleStorageEvent);
    }
    this.listeners.clear();
    this.messageListeners.clear();
  }
}
