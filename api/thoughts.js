
import crypto from "node:crypto";

const COOKIE_NAME = "thoughts_session";
const SESSION_LENGTH = 6 * 60 * 60; // 6 hours

function sign(value, secret) {
  return crypto
    .createHmac("sha256", secret)
    .update(value)
    .digest("hex");
}

function safeCompare(a, b) {
  const hashA = crypto.createHash("sha256").update(a).digest();
  const hashB = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function makeSession(secret) {
  const expires = Math.floor(Date.now() / 1000) + SESSION_LENGTH;
  return `${expires}.${sign(String(expires), secret)}`;
}

function validSession(req, secret) {
  const cookies = req.headers.cookie || "";
  const cookie = cookies
    .split(";")
    .map(part => part.trim())
    .find(part => part.startsWith(COOKIE_NAME + "="));

  if (!cookie) return false;

  const token = cookie.slice(COOKIE_NAME.length + 1);
  const parts = token.split(".");

  if (parts.length !== 2) return false;

  const [expires, signature] = parts;
  const expiry = Number(expires);

  if (!Number.isFinite(expiry) || expiry < Math.floor(Date.now() / 1000)) {
    return false;
  }

  return safeCompare(signature, sign(expires, secret));
}

export default function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("Pragma", "no-cache");

  const password = process.env.THOUGHTS_PASSWORD;
  const secret = process.env.THOUGHTS_SESSION_SECRET;

 if (!password || !secret) {
  return res.status(500).json({
    passwordFound: Boolean(password),
    sessionSecretFound: Boolean(secret),
    error: "Missing environment variable"
  });
}

  if (req.method === "POST") {
    const body = req.body || {};

    if (body.action === "logout") {
      res.setHeader(
        "Set-Cookie",
        `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=Strict; Path=/api/thoughts; Max-Age=0`
      );
      return res.status(200).json({ success: true });
    }

    if (body.action !== "login") {
      return res.status(400).json({ error: "Invalid action." });
    }

    if (
      typeof body.password !== "string" ||
      !safeCompare(body.password, password)
    ) {
      return res.status(401).json({ error: "Incorrect passcode." });
    }

    const token = makeSession(secret);

    res.setHeader(
      "Set-Cookie",
      `${COOKIE_NAME}=${token}; HttpOnly; Secure; SameSite=Strict; Path=/api/thoughts; Max-Age=${SESSION_LENGTH}`
    );

    return res.status(200).json({ success: true });
  }

  if (req.method === "GET") {
    if (!validSession(req, secret)) {
      return res.status(401).json({ error: "Please unlock your thoughts." });
    }

    const data = process.env.THOUGHTS_DATA;

    if (!data) {
      return res.status(500).json({ error: "Thoughts data is not configured." });
    }

    try {
      const thoughts = JSON.parse(data);
      return res.status(200).json({ thoughts });
    } catch {
      return res.status(500).json({ error: "Thoughts data is invalid." });
    }
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ error: "Method not allowed." });
}
