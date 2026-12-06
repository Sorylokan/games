// Trystero/WebRTC transport (same as Grid of Greed, own appId), loaded from the esm.sh CDN.
// Imported lazily by app.js when the player goes online.
import { joinRoom } from "https://esm.sh/trystero@0.25.4/nostr";
import { NetworkAdapter } from "./network-adapter.js";
import { MESSAGE_TYPES } from "./messages.js";

export class TrysteroNetwork extends NetworkAdapter {
  #room = null;
  #sendMessage = null;
  #sendPrivateMessage = null;

  async connect(roomId) {
    if (!roomId || typeof roomId !== "string") throw new Error("A room id is required.");
    this.disconnect();
    this.#room = joinRoom({ appId: "4dots" }, roomId);
    const messageAction = this.#room.makeAction("message");
    const privateMessageAction = this.#room.makeAction("private-message");
    this.#sendMessage = messageAction.send.bind(messageAction);
    this.#sendPrivateMessage = privateMessageAction.send.bind(privateMessageAction);
    const relay = (message, { peerId }) => { if (message?.type) this.emit(message.type, { message, peerId }); };
    messageAction.onMessage = relay;
    privateMessageAction.onMessage = relay;
    this.#room.onPeerJoin = (peerId) => this.emit(MESSAGE_TYPES.PLAYER_JOINED, { peerId });
    this.#room.onPeerLeave = (peerId) => this.emit(MESSAGE_TYPES.PLAYER_LEFT, { peerId });
    return { roomId };
  }

  disconnect() {
    this.#room?.leave();
    this.#room = null;
    this.#sendMessage = null;
    this.#sendPrivateMessage = null;
  }

  sendPublic(message) {
    if (!this.#sendMessage) throw new Error("The network is not connected.");
    this.#sendMessage(message);
  }

  sendPrivate(peerId, message) {
    if (!this.#sendPrivateMessage) throw new Error("The network is not connected.");
    this.#sendPrivateMessage(message, { target: peerId });
  }
}
