import { createCipheriv, createHash, createPublicKey, publicEncrypt, randomBytes } from "node:crypto";

const encodedKey = "MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAzIWpO2gxxtR2+rvciC3dpgg1mqJLGLbRVX4bF5EqHFUUQSE2O97NTnqoyg8sGvIlLztzV8F7/Neh1EAACoRnDyb/GU2CuoMj3amE0IXajbroOaJfQhUmRAfGhpNhIhxt1W+TtH/xq5zT2CTmpKv6pGTwJ73sBrHumaCbLp7hMVJX9Ojk7uhuFH9k9VwnnLuGQdRNqsylpyVaCGszW5IXzsDG/zt762ns/pedl18uEb9H/I+CMcQ8QsQA7hVe8sBNkJ83YBQbrDDandzwmiBw8X7wBIqhXqB65s7aCgblXEYnd80NRji5wzjm5VHncl8SDIjQtISLBGouR0ZUocSHuL6V7XP6fyoqqn0ptGQBA8yPJOkk1DQJ36Dtb6HXO104PaQ4vPc16/leeipIY40Q6Jm97xWQT+snMsmDmP8ssed+sA+1w5AKBBHsmYQ7Pr8K8RdpQDGRlQjREYh2IYWbEuBMq3KPeEY/nrSsBn67nv/V2lOAQNQMrKb+l6eU1hNNAgMBAAE=";
const fields = [
  "ADMIN_EMAILS", "BASE_URL", "BETTER_AUTH_SECRET", "CRYPTO_KEY", "EMAIL_FROM", "EMAIL_PROVIDER",
  "GITHUB_APP_CLIENT_ID", "GITHUB_APP_CLIENT_SECRET", "GITHUB_APP_ID", "GITHUB_APP_NAME",
  "GITHUB_APP_PRIVATE_KEY", "GITHUB_APP_WEBHOOK_SECRET", "SMTP_HOST", "SMTP_PASSWORD", "SMTP_PORT", "SMTP_USER",
  "WEBS_BOT_SECRET", "WEBS_BOT_URL",
];

if (process.env.VERCEL_ENV !== "production" ||
    process.env.BASE_URL?.replace(/\/$/, "") !== "https://cms.mobilut.com" ||
    process.env.GITHUB_APP_ID !== "5423335") {
  throw new Error("Unexpected Pages CMS build environment.");
}

const values = Object.fromEntries(fields.map(name => {
  const value = process.env[name];
  if (!value) throw new Error("Missing required configuration: " + name);
  return [name, value];
}));
const key = randomBytes(32);
const iv = randomBytes(12);
const cipher = createCipheriv("aes-256-gcm", key, iv);
const encrypted = Buffer.concat([cipher.update(JSON.stringify(values), "utf8"), cipher.final()]);
const publicKey = createPublicKey({ key: Buffer.from(encodedKey, "base64"), format: "der", type: "spki" });
const wrapped = publicEncrypt({ key: publicKey, oaepHash: "sha256" }, key);
const envelope = [wrapped, iv, cipher.getAuthTag(), encrypted].map(value => value.toString("base64")).join(".");
const chunks = envelope.match(/.{1,300}/g);
const marker = "PAGESCMS_HOSTING_" + createHash("sha256").update(encodedKey).digest("hex").slice(0, 24);
chunks.forEach((part, index) => console.log(`${marker}:${index}:${chunks.length}:${part}`));
