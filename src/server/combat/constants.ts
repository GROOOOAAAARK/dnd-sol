/**
 * Lifetime of attester-signed combat messages. Encounter tickets are signed
 * once per fight and only used at `start_combat`, so they need a generous
 * window (a reload or a retry after a failed attempt must not expire them).
 * Round payloads are signed per round and used immediately, so a shorter
 * window is enough.
 */
export const ENCOUNTER_TTL_SECONDS = 30 * 60;
export const ROUND_TTL_SECONDS = 10 * 60;
/** Lifetime of an attester-signed completion ticket. */
export const COMPLETION_TTL_SECONDS = 30 * 60;
