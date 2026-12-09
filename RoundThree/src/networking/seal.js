// Commit then reveal: a player first sends a hash of their move and a secret salt, and opens it only once both choices are locked in, so the host can't peek.
const hex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

const digest = async (move, salt) =>
  hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${move}:${salt}`)));

export async function sealMove(move) {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return { move, salt, hash: await digest(move, salt) };
}

export const checkSeal = async (hash, move, salt) =>
  typeof hash === "string" && typeof salt === "string" && salt.length === 32 && (await digest(move, salt)) === hash;
