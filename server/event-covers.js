import { randomUUID } from "node:crypto";
import multer from "multer";
import sharp from "sharp";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 1, fieldSize: 256 * 1024, parts: 3 },
}).single("cover");

export function parseEventForm(req, res, next) {
  if (!req.is("multipart/form-data")) return next();
  upload(req, res, (error) => {
    if (error) {
      return res.status(error.code === "LIMIT_FILE_SIZE" ? 413 : 400).json({
        error: error.code === "LIMIT_FILE_SIZE" ? "Choose an image of 5 MB or less." : "Could not read the event image upload.",
      });
    }
    try {
      const body = JSON.parse(req.body.event);
      if (!body || Array.isArray(body) || typeof body !== "object") throw new Error();
      req.body = body;
      next();
    } catch {
      res.status(400).json({ error: "Invalid event information." });
    }
  });
}

export async function prepareEventCover(file) {
  if (!file) return null;
  const data = file.buffer;
  const jpeg = data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  const png = data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const webp = data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP";
  if (!jpeg && !png && !webp) throw new Error("Choose a valid JPG, PNG or WebP image.");
  try {
    return await sharp(data, { limitInputPixels: 25_000_000, failOn: "error" })
      .rotate()
      .resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    throw new Error("This image could not be processed. Choose another image under 25 megapixels.");
  }
}

export async function saveEventCover(client, eventId, image, remove) {
  if (image) {
    const version = randomUUID();
    await client.query(
      `INSERT INTO event_covers(event_id, version, image) VALUES($1,$2,$3)
       ON CONFLICT(event_id) DO UPDATE SET version=EXCLUDED.version,image=EXCLUDED.image`,
      [eventId, version, image]
    );
    return version;
  }
  if (remove === true) {
    await client.query("DELETE FROM event_covers WHERE event_id=$1", [eventId]);
    return null;
  }
  const { rows } = await client.query("SELECT version FROM event_covers WHERE event_id=$1", [eventId]);
  return rows[0]?.version || null;
}
