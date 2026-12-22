export const TRACKS = [
  { id: "petualangan", name: "Petualangan Pulau", mood: "Ceria dan ringan" },
  { id: "gamelan", name: "Gamelan Ceria", mood: "Nuansa Nusantara" },
  { id: "arcade", name: "Lompat 8-Bit", mood: "Gaya gim klasik" },
  { id: "pantai", name: "Santai di Pantai", mood: "Pelan dan tenang" },
  { id: "lomba", name: "Lomba Terakhir", mood: "Cepat dan menegangkan" },
] as const;

export type TrackId = (typeof TRACKS)[number]["id"] | "sendiri";
