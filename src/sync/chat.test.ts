// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { playMorse } from '../app/morse.ts';
import { useUI } from '../app/ui.tsx';
import { setupI18n } from '../i18n/index.ts';
import { roomSocket, setSyncServer } from './api.ts';
import { discard, readChatPayload, resend, resetChat, RETRY, SEND_WAIT, send, startChat } from './chat.ts';
import { markRead, unread, useChat, useChatPrefs } from './chatState.ts';
import { newKey, randomText, seal, unseal } from './crypto.ts';
import { addFriend, addShare, refreshFriends, removeFriend, resetEngine, syncNow } from './engine.ts';
import { readFriendPayload, type RoomLink } from './merge.ts';
import { emptySync, useSync } from './state.ts';
import { fakeServer } from './testing.ts';

vi.mock('../app/morse.ts', () => ({ playMorse: vi.fn(async () => true) }));

const SERVER = 'https://sync.example';
let server: ReturnType<typeof fakeServer>;

const texts = () => useChat.getState().messages.map((m) => m.text);
const settle = async () => {
  await act(() => vi.advanceTimersByTimeAsync(2500));
  await act(() => syncNow());
};
/** A friend's room with its link in their share, as their app makes it. */
async function friendWithRoom(name = 'Erik') {
  const room: RoomLink = { id: randomText(), key: newKey() };
  server.claim(room.id, randomText(24));
  const link = await server.share(name, {}, 'pvp', room);
  return { room, link };
}
/** A friend writes, and the player's app has it. */
async function hear(room: RoomLink, text: string, extra: object = {}) {
  const count = useChat.getState().messages.length;
  await server.say(room, { v: 1, text, n: randomText(6), ...extra });
  await vi.waitFor(() => expect(useChat.getState().messages).toHaveLength(count + 1));
}

beforeAll(() => {
  setupI18n('en');
  setSyncServer(SERVER);
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  server = fakeServer(SERVER);
  vi.stubGlobal('fetch', server.fetch);
  vi.stubGlobal('WebSocket', server.WebSocket);
  resetEngine();
  resetChat();
  useSync.setState(emptySync(), true);
  useChatPrefs.setState({ morseIn: true, morseRaid: true, morseOut: true, seen: {} });
  useUI.setState({ chat: false, raiding: false, toasts: [] });
  vi.mocked(playMorse).mockClear();
});

afterEach(() => {
  resetChat();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the chat between friends', () => {
  it("hears a friend: the past week's messages at once, and a new one as Morse code, told about", async () => {
    const { room, link } = await friendWithRoom();
    await server.say(room, { v: 1, text: 'Old news', n: 'a1' });
    await addFriend(link);
    startChat();
    await vi.waitFor(() => expect(texts()).toEqual(['Old news']));
    expect(useChat.getState()).toMatchObject({ rooms: 1, online: 1 });
    // What came while the app was closed is new, but does not play.
    expect(unread(useChat.getState().messages, useChatPrefs.getState().seen)).toBe(1);
    expect(playMorse).not.toHaveBeenCalled();

    await hear(room, 'Extract at Crossroads');
    expect(playMorse).toHaveBeenCalledWith('Extract at Crossroads', 'Erik');
    expect(useUI.getState().toasts.at(-1)).toMatchObject({ title: 'Erik', sub: 'Extract at Crossroads' });
    expect(useChat.getState().messages[1]).toEqual({ from: link.id, room: room.id, id: 2, at: expect.any(String), text: 'Extract at Crossroads', morse: true });

    // Not as Morse code when the friend turned it off for their messages, nor while the player has it
    // off, nor in raid mode when they chose so.
    await hear(room, 'quiet', { morse: false });
    act(() => useChatPrefs.setState({ morseIn: false }));
    await hear(room, 'off here');
    act(() => useChatPrefs.setState({ morseIn: true, morseRaid: false }));
    act(() => useUI.getState().set({ raiding: true }));
    await hear(room, 'in the raid');
    act(() => useChatPrefs.setState({ morseRaid: true }));
    await hear(room, 'in the raid, on');
    expect(vi.mocked(playMorse).mock.calls.map(([text]) => text)).toEqual(['Extract at Crossroads', 'in the raid, on']);

    // Read once the chat is open: no more toasts then.
    expect(unread(useChat.getState().messages, useChatPrefs.getState().seen)).toBe(6);
    act(() => useUI.getState().set({ chat: true, toasts: [] }));
    act(() => markRead());
    await hear(room, 'seen at once');
    expect(unread(useChat.getState().messages, useChatPrefs.getState().seen)).toBe(0);
    expect(useUI.getState().toasts).toEqual([]);
  });

  it("sends the player's message encrypted to everyone they share with, and shows it once the server has it", async () => {
    const share = addShare('Erik');
    await settle();
    const own = useSync.getState().room!;
    const link = readFriendPayload(await unseal(share.key, server.records.get(share.id)!.data))!.room!;
    startChat();
    await vi.waitFor(() => expect(useChat.getState().online).toBe(1));
    // A friend's device listens in the player's room.
    const friend = new server.WebSocket(roomSocket(link.id, 0));

    expect(send('   ')).toBe(false);
    expect(send('  Meet at the bunker  ')).toBe(true);
    expect(useChat.getState().messages).toEqual([expect.objectContaining({ from: 'me', id: 0, text: 'Meet at the bunker' })]);
    await vi.waitFor(() => expect(useChat.getState().messages).toEqual([expect.objectContaining({ id: 1, text: 'Meet at the bunker' })]));

    // The server has only the encrypted text; the friend opens it with the key from the share, and the
    // player's token stays with the player.
    const [stored] = (server.rooms.get(own.id) as { msgs: { data: string }[] }).msgs;
    expect(stored.data).not.toContain('bunker');
    expect(await unseal(link.key, stored.data)).toMatchObject({ v: 1, text: 'Meet at the bunker' });
    await vi.waitFor(() => expect(friend.received.at(-1)).toContain('"t":"msg"'));
    expect(friend.received.join()).not.toContain(own.token);

    // With Morse code turned off for friends, the message says so.
    act(() => useChatPrefs.setState({ morseOut: false }));
    send('psst');
    await vi.waitFor(() => expect(useChat.getState().messages.at(-1)?.id).toBe(2));
    const second = (server.rooms.get(own.id) as { msgs: { data: string }[] }).msgs[1];
    expect(readChatPayload(await unseal(link.key, second.data))).toMatchObject({ text: 'psst', morse: false });
    // A friend cannot post in it: the server answers that it is not theirs.
    friend.send(JSON.stringify({ t: 'post', token: randomText(24), data: 'abc', n: 'x1' }));
    await vi.waitFor(() => expect(friend.received.at(-1)).toContain('"error":"token"'));
  });

  it('keeps a message that did not get through, to send again or take away', async () => {
    addShare('Erik');
    await settle();
    const own = useSync.getState().room!;
    startChat();
    await vi.waitFor(() => expect(useChat.getState().online).toBe(1));

    // The connection is lost: the message waits, then counts as not sent.
    server.state.down = true;
    server.drop(own.id);
    await vi.waitFor(() => expect(useChat.getState().online).toBe(0));
    send('Anyone there?');
    await act(() => vi.advanceTimersByTimeAsync(SEND_WAIT));
    expect(useChat.getState().messages[0]).toMatchObject({ id: 0, failed: 'error' });

    // Back: it connects again by itself, and the message goes when sent again.
    server.state.down = false;
    await act(() => vi.advanceTimersByTimeAsync(RETRY.slice(0, 4).reduce((a, b) => a + b, 0) * 1500));
    await vi.waitFor(() => expect(useChat.getState().online).toBe(1));
    resend(useChat.getState().messages[0].n!);
    await vi.waitFor(() => expect(useChat.getState().messages).toEqual([expect.objectContaining({ id: 1, text: 'Anyone there?' })]));
    expect(useChat.getState().messages[0].failed).toBeUndefined();

    // Too many in a minute: said so; taken away on request.
    server.state.rate = true;
    send('spam');
    await vi.waitFor(() => expect(useChat.getState().messages.at(-1)).toMatchObject({ text: 'spam', failed: 'rate' }));
    discard(useChat.getState().messages.at(-1)!.n!);
    expect(texts()).toEqual(['Anyone there?']);
  });

  it('connects again after the connection drops, and asks only for what it missed', async () => {
    const { room, link } = await friendWithRoom();
    await addFriend(link);
    startChat();
    await hear(room, 'one');
    server.state.down = true;
    server.drop(room.id);
    await vi.waitFor(() => expect(useChat.getState().online).toBe(0));
    await server.say(room, { v: 1, text: 'two', n: 'b2' });
    server.state.down = false;
    await act(() => vi.advanceTimersByTimeAsync(RETRY[1] * 1500));
    await vi.waitFor(() => expect(texts()).toEqual(['one', 'two']));
    expect(server.sockets.at(-1)!.url).toBe(roomSocket(room.id, 1));
    // Missed while away: new, but not played.
    expect(vi.mocked(playMorse).mock.calls.map(([text]) => text)).toEqual(['one']);

    // A connection that went quiet without closing (a computer that slept) is made again.
    const quiet = server.sockets.at(-1)!;
    quiet.onmessage = null;
    await act(() => vi.advanceTimersByTimeAsync(4 * 30_000));
    expect(server.sockets.at(-1)).not.toBe(quiet);
    await vi.waitFor(() => expect(useChat.getState().online).toBe(1));
  });

  it("follows a friend's new room when the old one is removed, and leaves a friend the player removed", async () => {
    const { room, link } = await friendWithRoom();
    await addFriend(link);
    startChat();
    await hear(room, 'before');

    // The friend stopped sharing with someone: their old room goes, and their share is read again in
    // a moment. It still has the old room: that is not tried again.
    const record = server.records.get(link.id)!;
    const readAt = useSync.getState().friends[0].fetchedAt;
    server.remove(room.id);
    await vi.waitFor(() => expect(useChat.getState().rooms).toBe(0));
    await act(() => vi.advanceTimersByTimeAsync(5000));
    await vi.waitFor(() => expect(useSync.getState().friends[0].fetchedAt).not.toBe(readAt));
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(server.sockets.filter((ws) => ws.url.includes(room.id))).toHaveLength(1);
    expect(useChat.getState().rooms).toBe(0);

    // Their share gets the new room: followed once read.
    const next: RoomLink = { id: randomText(), key: newKey() };
    server.claim(next.id, randomText(24));
    const payload = readFriendPayload(await unseal(link.key, record.data))!;
    record.data = await seal(link.key, { ...payload, room: next });
    await act(() => refreshFriends(true));
    await vi.waitFor(() => expect(server.listening(next.id)).toHaveLength(1));
    await hear(next, 'after');
    expect(texts()).toEqual(['before', 'after']);

    act(() => removeFriend(link.id));
    expect(server.listening(next.id)).toHaveLength(0);
    expect(useChat.getState()).toMatchObject({ messages: [], rooms: 0 });
  });

  it("makes the player's room again when the server no longer has it", async () => {
    const share = addShare('Erik');
    await settle();
    const old = useSync.getState().room!;
    startChat();
    await vi.waitFor(() => expect(useChat.getState().online).toBe(1));
    server.remove(old.id);
    await vi.waitFor(() => expect(useSync.getState().room?.id).not.toBe(old.id));
    const room = useSync.getState().room!;
    await vi.waitFor(() => expect(server.listening(room.id)).toHaveLength(1));
    // The friends get the new room in the share.
    expect(readFriendPayload(await unseal(share.key, server.records.get(share.id)!.data))?.room?.id).toBe(room.id);
  });

  it('reads only valid messages', () => {
    expect(readChatPayload({ v: 1, text: ' hi ', n: 'abc' })).toEqual({ text: 'hi', morse: true, n: 'abc' });
    expect(readChatPayload({ v: 1, text: 'x'.repeat(600), morse: false })).toEqual({ text: 'x'.repeat(500), morse: false });
    expect(readChatPayload({ v: 1, text: 'hi', n: '<b>' })).toEqual({ text: 'hi', morse: true });
    for (const bad of [null, 'hi', { v: 2, text: 'hi' }, { v: 1, text: '   ' }, { v: 1, text: 5 }]) expect(readChatPayload(bad)).toBeNull();
  });
});
