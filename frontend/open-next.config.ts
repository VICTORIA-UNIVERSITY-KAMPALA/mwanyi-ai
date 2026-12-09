import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// No incremental cache binding yet: the signed-in app renders on the phone, and public pages are static.
export default defineCloudflareConfig();
