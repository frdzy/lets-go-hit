/** Not `.co`, which is mostly a slip of `.com`. Another ending only gets a warning, so the list can stay short. */
const common = /\.(com|net|org|edu|gov|mil|io|me|us|ca|uk|app|dev|ai|info|biz)$/i;

/** False for an address that is worth a second look, such as ana@example.ccom. */
export const hasCommonEnding = (email: string) => common.test(email);
