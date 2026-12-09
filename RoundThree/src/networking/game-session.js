// Host and guest sessions: wire the transport to the host authority, or to the guest's screen.
import { HostAuthority } from "./host-authority.js";
import { MESSAGE_TYPES } from "./messages.js";

export function createHostSession(transport, { hostName, settings, random, clock, onState }) {
  const authority = new HostAuthority({ transport, hostName, settings, random, clock, onState });
  const offs = [
    transport.on(MESSAGE_TYPES.REQUEST_ACTION, ({ message, peerId }) => authority.handleRequest(message.action, peerId)),
    transport.on(MESSAGE_TYPES.PLAYER_HELLO, ({ message, peerId }) => authority.assignPeer(peerId, message.name, message.seatToken)),
    transport.on(MESSAGE_TYPES.PLAYER_LEFT, ({ peerId }) => authority.releasePeer(peerId)),
  ];
  authority.broadcast();
  return {
    request: (action) => authority.handleRequest(action),
    dispose: () => { offs.forEach((off) => off()); authority.dispose(); },
  };
}

// The guest learns who the host is from the peer that sends the game state, so it can tell when that peer leaves.
// Requests go to the host alone once known: other players never receive anyone's opened choice early.
export function createGuestSession(transport, { name, seatToken, onState, onAssigned, onRefused, onHostLeft }) {
  let hostPeer = null;
  const hello = () => transport.sendPublic({ type: MESSAGE_TYPES.PLAYER_HELLO, name, seatToken });
  const offs = [
    transport.on(MESSAGE_TYPES.STATE_UPDATE, ({ message, peerId }) => { hostPeer = peerId; onState(message.state); }),
    transport.on(MESSAGE_TYPES.PLAYER_ASSIGNED, ({ message }) => onAssigned(message.seat)),
    transport.on(MESSAGE_TYPES.ROOM_REFUSED, ({ message }) => onRefused(message.reason)),
    transport.on(MESSAGE_TYPES.PLAYER_LEFT, ({ peerId }) => { if (peerId === hostPeer) onHostLeft(); }),
    // A host that (re)appears hasn't heard our hello yet.
    transport.on(MESSAGE_TYPES.PLAYER_JOINED, hello),
  ];
  hello();
  return {
    request: (action) => {
      const message = { type: MESSAGE_TYPES.REQUEST_ACTION, action };
      if (hostPeer) transport.sendPrivate(hostPeer, message);
      else transport.sendPublic(message);
    },
    dispose: () => offs.forEach((off) => off()),
  };
}
