
import crypto from "node:crypto";
import { Readable } from "node:stream";
import { get, put } from "@vercel/blob";

const COOKIE_NAME = "thoughts_session";
const SESSION_LENGTH = 6 * 60 * 60;
const DIARY_PATH = "private/diary/thoughts.json";
const PHOTO_FOLDER = "private/diary/photos/";
const MAX_PHOTO_SIZE = 2 * 1024 * 1024;

function sign(value, secret) {
  return crypto.createHmac("sha256", secret).update(value).digest("hex");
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

function validPhotoPath(path) {
  return (
    typeof path === "string" &&
    /^private\/diary\/photos\/[a-f0-9-]{36}$/.test(path)
  );
}

function validateThoughts(thoughts) {
  if (!Array.isArray(thoughts) || thoughts.length > 500) return false;

  const ids = new Set();

  return thoughts.every(item => {
    if (
      !item ||
      typeof item.id !== "string" ||
      typeof item.title !== "string" ||
      typeof item.content !== "string" ||
      !item.id.trim() ||
      !item.title.trim() ||
      item.id.length > 100 ||
      item.title.length > 200 ||
      item.content.length > 50000 ||
      ids.has(item.id) ||
      (item.photo && !validPhotoPath(item.photo))
    ) {
      return false;
    }

    ids.add(item.id);
    return true;
  });
}

async function readThoughts() {
  const stored = await get(DIARY_PATH, {
    access: "private",
    useCache: false
  });

  if (stored?.statusCode === 200) {
    const text = await new Response(stored.stream).text();
    const thoughts = JSON.parse(text);

    if (!validateThoughts(thoughts)) {
      throw new Error("Stored diary data is invalid.");
    }

    return thoughts;
  }

  const oldData = process.env.THOUGHTS_DATA;

  if (!oldData) {
    throw new Error("No diary data is available.");
  }

  const thoughts = JSON.parse(oldData);

  if (!validateThoughts(thoughts)) {
    throw new Error("Old diary data is invalid.");
  }

  await put(DIARY_PATH, JSON.stringify(thoughts), {
    access: "private",
    contentType: "application/json"
  });

  return thoughts;
}

async function saveThoughts(thoughts) {
  if (!validateThoughts(thoughts)) {
    throw new Error("Diary entries are invalid.");
  }

  await put(DIARY_PATH, JSON.stringify(thoughts), {
    access: "private",
    contentType: "application/json",
    allowOverwrite: true
  });
}

async function uploadPhoto(body) {
  if (
    typeof body.photoData !== "string" ||
    typeof body.contentType !== "string"
  ) {
    throw new Error("Photo data is missing.");
  }

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/gif"
  ];

  if (!allowedTypes.includes(body.contentType)) {
    throw new Error("Unsupported photo type.");
  }

  const match = body.photoData.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);

  if (!match || match[1] !== body.contentType) {
    throw new Error("Invalid photo data.");
  }

  const buffer = Buffer.from(match[2], "base64");

  if (
    buffer.length === 0 ||
    buffer.length > MAX_PHOTO_SIZE ||
    buffer.toString("base64") !== match[2]
  ) {
    throw new Error("Photo must be 2 MB or smaller.");
  }

  const pathname = PHOTO_FOLDER + crypto.randomUUID();

  await put(pathname, buffer, {
    access: "private",
    contentType: body.contentType,
    addRandomSuffix: false
  });

  return pathname;
}

async function sendPhoto(req, res) {
  const url = new URL(req.url, "https://example.com");
  const pathname = url.searchParams.get("photo");

  if (!validPhotoPath(pathname)) {
    return res.status(400).json({ error: "Invalid photo." });
  }

  const stored = await get(pathname, {
    access: "private",
    useCache: false
  });

  if (!stored || stored.statusCode !== 200) {
    return res.status(404).json({ error: "Photo not found." });
  }

  res.setHeader("Content-Type", stored.blob.contentType || "application/octet-stream");
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("X-Content-Type-Options", "nosniff");

  const buffer = Buffer.from(
    await new Response(stored.stream).arrayBuffer()
  );

  return res.status(200).send(buffer);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("Pragma", "no-cache");

  const password = process.env.THOUGHTS_PASSWORD;
  const secret = process.env.THOUGHTS_SESSION_SECRET;

  if (!password || !secret) {
    return res.status(500).json({
      error: "Thoughts security is not configured."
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

    if (body.action === "login") {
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

    if (!validSession(req, secret)) {
      return res.status(401).json({ error: "Please unlock your thoughts." });
    }

    if (body.action === "uploadPhoto") {
      try {
        const photo = await uploadPhoto(body);
        return res.status(200).json({ success: true, photo });
      } catch (error) {
        return res.status(400).json({
          error: error.message || "Could not upload photo."
        });
      }
    }

    if (body.action === "save") {
      try {
        await saveThoughts(body.thoughts);
        return res.status(200).json({ success: true });
      } catch {
        return res.status(400).json({ error: "Could not save your thoughts." });
      }
    }

    return res.status(400).json({ error: "Invalid action." });
  }

  if (req.method === "GET") {
    if (!validSession(req, secret)) {
      return res.status(401).json({ error: "Please unlock your thoughts." });
    }

    if (req.url?.includes("photo=")) {
      try {
        return await sendPhoto(req, res);
      } catch {
        return res.status(500).json({ error: "Could not load photo." });
      }
    }

    try {
      const thoughts = await readThoughts();
      return res.status(200).json({ thoughts });
    } catch {
      return res.status(500).json({ error: "Could not load your thoughts." });
    }
  }

  res.setHeader("Allow", "GET, POST");
  return res.status(405).json({ error: "Method not allowed." });
}
