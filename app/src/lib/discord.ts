/** A Discord channel webhook URL, and nothing else (no other host, path or query). Used by Studio and the server. */
export const DISCORD_WEBHOOK = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d{15,22}\/[\w-]{30,100}$/;
