
export default function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { password } = req.body || {};

  if (!process.env.THOUGHTS_PASSWORD) {
    return res.status(500).json({ error: "Password not configured" });
  }

  if (password !== process.env.THOUGHTS_PASSWORD) {
    return res.status(401).json({ error: "Incorrect passcode" });
  }

  return res.status(200).json({ success: true });
}
