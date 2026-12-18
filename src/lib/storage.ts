import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  AssistantMode,
  AssistantPreset,
  AttachmentMeta,
  ChatMessage,
  ChatThread,
  SourceLink,
  ThinkingLevel,
} from '../types/assistant';

const GUEST_THREADS_KEY = 'lumen_guest_threads_v1';
const GUEST_MESSAGES_KEY = 'lumen_guest_messages_v1';
const GUEST_PRESETS_KEY = 'lumen_guest_presets_v1';

export function makeSafeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function clampString(val: string, max: number): string {
  return val.slice(0, max);
}

function sanitizeAttachments(items: AttachmentMeta[]): AttachmentMeta[] {
  return items.slice(0, 4).map((att) => ({
    name: clampString(att.name || 'file', 200),
    mimeType: clampString(att.mimeType || 'application/octet-stream', 100),
  }));
}

function sanitizeSources(items: SourceLink[]): SourceLink[] {
  return items
    .filter((s) => s && typeof s.url === 'string' && s.url.trim().length > 0)
    .slice(0, 15)
    .map((s) => ({
      title: clampString((s.title || s.url).trim(), 300),
      url: clampString(s.url.trim(), 1000),
    }));
}

// ==========================================
// Local Guest Storage Helpers
// ==========================================

export function loadGuestThreads(): ChatThread[] {
  try {
    const raw = localStorage.getItem(GUEST_THREADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ChatThread[];
    return Array.isArray(parsed) ? parsed.sort((a, b) => b.updatedAtMs - a.updatedAtMs) : [];
  } catch {
    return [];
  }
}

export function saveGuestThreads(threads: ChatThread[]): void {
  try {
    localStorage.setItem(GUEST_THREADS_KEY, JSON.stringify(threads.slice(0, 60)));
  } catch {
    // Ignore quota errors
  }
}

export function loadGuestMessages(threadId: string): ChatMessage[] {
  try {
    const raw = localStorage.getItem(GUEST_MESSAGES_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) as Record<string, ChatMessage[]>;
    const list = map?.[threadId];
    return Array.isArray(list) ? list.sort((a, b) => a.createdAtMs - b.createdAtMs) : [];
  } catch {
    return [];
  }
}

export function saveGuestMessages(threadId: string, messages: ChatMessage[]): void {
  try {
    const raw = localStorage.getItem(GUEST_MESSAGES_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, ChatMessage[]>) : {};
    map[threadId] = messages;
    localStorage.setItem(GUEST_MESSAGES_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors
  }
}

export function deleteGuestThread(threadId: string): void {
  try {
    const threads = loadGuestThreads().filter((t) => t.id !== threadId);
    saveGuestThreads(threads);
    const raw = localStorage.getItem(GUEST_MESSAGES_KEY);
    if (raw) {
      const map = JSON.parse(raw) as Record<string, ChatMessage[]>;
      delete map[threadId];
      localStorage.setItem(GUEST_MESSAGES_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore
  }
}

export function loadGuestPresets(): AssistantPreset[] {
  try {
    const raw = localStorage.getItem(GUEST_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AssistantPreset[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveGuestPresets(presets: AssistantPreset[]): void {
  try {
    localStorage.setItem(GUEST_PRESETS_KEY, JSON.stringify(presets.slice(0, 30)));
  } catch {
    // Ignore
  }
}

// ==========================================
// Firestore Cloud Persistence
// ==========================================

export async function syncUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}/private/profile`;
  const ref = doc(db, 'users', user.uid, 'private', 'profile');
  const displayName = clampString((user.displayName || user.email || 'User').trim(), 120);
  const email = clampString((user.email || '').trim(), 254);
  const photoURL = user.photoURL ? clampString(user.photoURL, 1024) : '';

  if (!email) return;

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      const payload: Record<string, unknown> = {
        uid: user.uid,
        displayName,
        email,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoURL) payload.photoURL = photoURL;
      await setDoc(ref, payload);
    } else {
      const payload: Record<string, unknown> = {
        displayName,
        email,
        updatedAt: serverTimestamp(),
      };
      if (photoURL) payload.photoURL = photoURL;
      await updateDoc(ref, payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeThreads(
  uid: string,
  onData: (threads: ChatThread[]) => void,
): () => void {
  const path = `users/${uid}/threads`;
  const q = query(
    collection(db, 'users', uid, 'threads'),
    where('ownerId', '==', uid),
    orderBy('updatedAt', 'desc'),
    limit(50),
  );

  return onSnapshot(
    q,
    (snap) => {
      const rows: ChatThread[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          title: String(data.title || 'Untitled chat'),
          mode: (data.mode as AssistantMode) || 'general',
          systemPrompt: String(data.systemPrompt || ''),
          thinkingLevel: (data.thinkingLevel as ThinkingLevel) || 'medium',
          webSearch: Boolean(data.webSearch),
          messageCount: typeof data.messageCount === 'number' ? data.messageCount : 0,
          lastMessagePreview: String(data.lastMessagePreview || ''),
          createdAtMs: toMs(data.createdAt),
          updatedAtMs: toMs(data.updatedAt),
        };
      });
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeMessages(
  uid: string,
  threadId: string,
  onData: (messages: ChatMessage[]) => void,
): () => void {
  const path = `users/${uid}/threads/${threadId}/messages`;
  const q = query(
    collection(db, 'users', uid, 'threads', threadId, 'messages'),
    where('ownerId', '==', uid),
    where('threadId', '==', threadId),
    orderBy('createdAt', 'asc'),
    limit(150),
  );

  return onSnapshot(
    q,
    (snap) => {
      const rows: ChatMessage[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          threadId,
          role: data.role === 'assistant' ? 'assistant' : 'user',
          content: String(data.content || ''),
          attachments: Array.isArray(data.attachments) ? data.attachments : [],
          sources: Array.isArray(data.sources) ? data.sources : [],
          createdAtMs: toMs(data.createdAt),
        };
      });
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribePresets(
  uid: string,
  onData: (presets: AssistantPreset[]) => void,
): () => void {
  const path = `users/${uid}/presets`;
  const q = query(
    collection(db, 'users', uid, 'presets'),
    where('ownerId', '==', uid),
    orderBy('updatedAt', 'desc'),
    limit(30),
  );

  return onSnapshot(
    q,
    (snap) => {
      const rows: AssistantPreset[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || 'Custom Preset'),
          description: String(data.description || ''),
          systemPrompt: String(data.systemPrompt || ''),
          thinkingLevel: (data.thinkingLevel as ThinkingLevel) || 'medium',
          webSearch: Boolean(data.webSearch),
          createdAtMs: toMs(data.createdAt),
          updatedAtMs: toMs(data.updatedAt),
        };
      });
      onData(rows);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function createThreadWithFirstMessage(
  uid: string,
  thread: ChatThread,
  userMessage: ChatMessage,
): Promise<void> {
  const path = `users/${uid}/threads/${thread.id}`;
  try {
    const batch = writeBatch(db);
    const threadRef = doc(db, 'users', uid, 'threads', thread.id);
    const msgRef = doc(db, 'users', uid, 'threads', thread.id, 'messages', userMessage.id);

    batch.set(threadRef, {
      ownerId: uid,
      title: clampString(thread.title.trim() || 'New conversation', 140),
      mode: thread.mode,
      systemPrompt: clampString(thread.systemPrompt, 4000),
      thinkingLevel: thread.thinkingLevel,
      webSearch: Boolean(thread.webSearch),
      messageCount: 1,
      lastMessagePreview: clampString(userMessage.content.trim(), 200),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(msgRef, {
      ownerId: uid,
      threadId: thread.id,
      role: userMessage.role,
      content: clampString(userMessage.content, 60000),
      attachments: sanitizeAttachments(userMessage.attachments),
      sources: sanitizeSources(userMessage.sources),
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function appendMessageToThread(
  uid: string,
  threadId: string,
  message: ChatMessage,
  nextMessageCount: number,
  nextTitle?: string,
): Promise<void> {
  const path = `users/${uid}/threads/${threadId}/messages/${message.id}`;
  try {
    const batch = writeBatch(db);
    const threadRef = doc(db, 'users', uid, 'threads', threadId);
    const msgRef = doc(db, 'users', uid, 'threads', threadId, 'messages', message.id);

    batch.set(msgRef, {
      ownerId: uid,
      threadId,
      role: message.role,
      content: clampString(message.content, 60000),
      attachments: sanitizeAttachments(message.attachments),
      sources: sanitizeSources(message.sources),
      createdAt: serverTimestamp(),
    });

    const threadUpdate: Record<string, unknown> = {
      messageCount: nextMessageCount,
      lastMessagePreview: clampString(message.content.trim(), 200),
      updatedAt: serverTimestamp(),
    };
    if (nextTitle) {
      threadUpdate.title = clampString(nextTitle.trim(), 140);
    }

    batch.update(threadRef, threadUpdate);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function renameCloudThread(
  uid: string,
  threadId: string,
  title: string,
): Promise<void> {
  const path = `users/${uid}/threads/${threadId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'threads', threadId), {
      title: clampString(title.trim() || 'Untitled chat', 140),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCloudThreadSettings(
  uid: string,
  threadId: string,
  settings: {
    mode: AssistantMode;
    systemPrompt: string;
    thinkingLevel: ThinkingLevel;
    webSearch: boolean;
  },
): Promise<void> {
  const path = `users/${uid}/threads/${threadId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'threads', threadId), {
      mode: settings.mode,
      systemPrompt: clampString(settings.systemPrompt, 4000),
      thinkingLevel: settings.thinkingLevel,
      webSearch: Boolean(settings.webSearch),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudThread(uid: string, threadId: string): Promise<void> {
  const path = `users/${uid}/threads/${threadId}`;
  try {
    const msgsQuery = query(
      collection(db, 'users', uid, 'threads', threadId, 'messages'),
      where('ownerId', '==', uid),
      where('threadId', '==', threadId),
      limit(200),
    );
    const msgsSnap = await getDocs(msgsQuery);
    const batch = writeBatch(db);
    for (const msgDoc of msgsSnap.docs) {
      batch.delete(msgDoc.ref);
    }
    batch.delete(doc(db, 'users', uid, 'threads', threadId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteCloudMessage(
  uid: string,
  threadId: string,
  messageId: string,
  remainingCount: number,
  lastPreview: string,
): Promise<void> {
  const path = `users/${uid}/threads/${threadId}/messages/${messageId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'threads', threadId, 'messages', messageId));
    batch.update(doc(db, 'users', uid, 'threads', threadId), {
      messageCount: Math.max(0, remainingCount),
      lastMessagePreview: clampString(lastPreview, 200),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCloudPreset(uid: string, preset: AssistantPreset, isNew: boolean): Promise<void> {
  const path = `users/${uid}/presets/${preset.id}`;
  try {
    const ref = doc(db, 'users', uid, 'presets', preset.id);
    if (isNew) {
      await setDoc(ref, {
        ownerId: uid,
        name: clampString(preset.name.trim() || 'Custom Preset', 80),
        description: clampString(preset.description.trim(), 240),
        systemPrompt: clampString(preset.systemPrompt.trim() || 'You are a helpful AI assistant.', 4000),
        thinkingLevel: preset.thinkingLevel,
        webSearch: Boolean(preset.webSearch),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: clampString(preset.name.trim() || 'Custom Preset', 80),
        description: clampString(preset.description.trim(), 240),
        systemPrompt: clampString(preset.systemPrompt.trim() || 'You are a helpful AI assistant.', 4000),
        thinkingLevel: preset.thinkingLevel,
        webSearch: Boolean(preset.webSearch),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudPreset(uid: string, presetId: string): Promise<void> {
  const path = `users/${uid}/presets/${presetId}`;
  try {
    await writeBatch(db)
      .delete(doc(db, 'users', uid, 'presets', presetId))
      .commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
