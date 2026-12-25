export const FILES = "/mascot/character";
type Reader = (name: string) => Promise<ArrayBuffer>;

let read: Reader = async (name) => {
  const response = await fetch(`${FILES}/${name}`);
  if (!response.ok) throw new Error(`${response.status} for ${name}`);
  return response.arrayBuffer();
};
/** His body, face, gear and voice. */
export const file: Reader = (name) => read(name);
/** The phone app has his files inside it, so it hands them over instead of downloading them. */
export const carryFiles = (reader: Reader) => { read = reader; };
