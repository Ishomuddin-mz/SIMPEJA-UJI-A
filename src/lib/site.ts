/**
 * Public address of the game, when the host provides it. Every other address of
 * a Vercel project asks visitors to log in, so invitations must use this one.
 */
export const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : null;

/** The editing preview is locked: nobody else can open its links. */
export const isPrivatePreview = process.env.E2B_SANDBOX === "true";
