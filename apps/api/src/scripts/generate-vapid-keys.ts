import { generateVAPIDKeys } from "web-push";

// Prints a new key pair for .env. Changing the keys drops existing subscriptions.
const keys = generateVAPIDKeys();

console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
console.log("VAPID_SUBJECT=mailto:you@your-domain.example");
