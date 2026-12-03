export const avatars = [
  { id: 1, name: "Mamut" },
  { id: 2, name: "Zorro" },
  { id: 3, name: "Rana" },
  { id: 4, name: "Mapache" },
  { id: 5, name: "Tigre" },
  { id: 6, name: "Panda" },
  { id: 7, name: "Lobo" },
  { id: 8, name: "Conejo" },
  { id: 9, name: "Oso" },
  { id: 10, name: "Búho" },
  { id: 11, name: "Cocodrilo" },
  { id: 12, name: "Mono" },
  { id: 13, name: "Pingüino" },
  { id: 14, name: "Gato" },
  { id: 15, name: "Bulldog" },
  { id: 16, name: "Ardilla" },
  { id: 17, name: "Camaleón" },
  { id: 18, name: "Koala" },
  { id: 19, name: "Cabra" },
  { id: 20, name: "Ajolote" },
] as const;

export function readAvatar(value: unknown) {
  return avatars.find(({ id }) => String(id) === value)?.id ?? null;
}

export function avatarImage(id: number) {
  const version = id === 14 ? "?v=raider" : "";
  return `/avatares/${id}.webp${version}`;
}
