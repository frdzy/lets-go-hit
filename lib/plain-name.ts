/**
 * Names go into emails that the app sends to people who do not know it. Mail programs turn
 * "example.com" into a link, so a name with a web address could advertise anything.
 */
const webAddress = /:\/\/|www\.|[^\s.]\.\p{L}{2,}/iu;

export const isPlain = (text: string) => !webAddress.test(text) && !/\p{C}/u.test(text);

/** For a text that was saved without the check, such as a court. */
export const plainOr = <T>(text: string | null | undefined, other: T) =>
  text && isPlain(text) && text.length <= 200 ? text : other;

const firstName = (name: string) => name.trim().normalize("NFKC").toLowerCase().split(/\s+/)[0];

/** "Gus" and "gus Lee" can be one person. Only a question for that person, never an answer. */
export const maybeSamePerson = (a: string, b: string) => !!firstName(a) && firstName(a) === firstName(b);
