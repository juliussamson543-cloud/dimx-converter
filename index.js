// index.js
import { Client, GatewayIntentBits, EmbedBuilder } from "discord.js";
import express from "express";
import axios from "axios";
import FormData from "form-data";
import { nanoid } from "nanoid";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { spawn } from "child_process";

// Fix ES module paths
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ENV
const DISCORD_TOKEN = process.env.DISCORD_TOKEN;
const PORT = process.env.PORT ? Number(process.env.PORT) : 5000;

// MP3 download folder
const MP3_DIR = path.join(__dirname, "mp3s");
if (!fs.existsSync(MP3_DIR)) fs.mkdirSync(MP3_DIR, { recursive: true });

// -------------------------------------------
// YT-DLP RUNNER
// -------------------------------------------
function runYtDlp(args, opts = {}) {
  return new Promise((resolve, reject) => {
    const proc = spawn("yt-dlp", args, { env: process.env, ...opts });
    let stdout = "";
    let stderr = "";

    proc.stdout.on("data", (d) => (stdout += d.toString()));
    proc.stderr.on("data", (d) => (stderr += d.toString()));

    proc.on("error", (err) => reject(err));
    proc.on("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`yt-dlp failed (code ${code}): ${stderr || stdout}`));
    });
  });
}

// -------------------------------------------
// Catbox upload
// -------------------------------------------
async function uploadToCatbox(filePath) {
  try {
    const form = new FormData();
    form.append("reqtype", "fileupload");
    form.append("fileToUpload", fs.createReadStream(filePath));

    const res = await axios.post("https://catbox.moe/user/api.php", form, {
      headers: form.getHeaders(),
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
      timeout: 120000,
    });

    if (typeof res.data === "string" && res.data.startsWith("http")) {
      return res.data;
    }

    throw new Error("Invalid Catbox response: " + JSON.stringify(res.data));
  } catch (err) {
    console.error("Catbox upload failed:", err);
    return null;
  }
}

// -------------------------------------------
// Discord Client
// -------------------------------------------
const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
});

// -------------------------------------------
// Express (uptime)
// -------------------------------------------
const app = express();
app.get("/", (req, res) => res.send("MP3 Downloader Bot Running!"));
app.listen(PORT, "0.0.0.0", () => console.log(`🌐 Express server up on ${PORT}`));

// -------------------------------------------
// Helpers
// -------------------------------------------
function formatDuration(seconds) {
  if (seconds === undefined || seconds === null) return "Unknown";
  const s = Number(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60).toString().padStart(2, "0");
  if (h > 0) return `${h}:${m.toString().padStart(2, "0")}:${sec}`;
  return `${m}:${sec}`;
}

// -------------------------------------------
// Bot events & commands
// -------------------------------------------
client.once("ready", () => {
  console.log(`✅ Logged in as ${client.user.tag}`);
});

client.on("messageCreate", async (message) => {
  if (message.author.bot) return;

  const prefix = "!";
  if (!message.content.startsWith(prefix)) return;

  const args = message.content.slice(prefix.length).trim().split(/\s+/);
  const command = args.shift().toLowerCase();

  if (command === "help") {
    const embed = new EmbedBuilder()
      .setColor(0x0099ff)
      .setTitle("🎵 MP3 Bot Commands")
      .addFields(
        { name: "!download <url>", value: "Convert YouTube to MP3" },
        { name: "!dl <url>", value: "Short alias" },
        { name: "!help", value: "Show this list" }
      );
    return message.reply({ embeds: [embed] });
  }

  if (command === "download" || command === "dl") {
    const url = args[0];
    if (!url) return message.reply("❌ Provide a YouTube URL!");
    if (!url.includes("youtube.com") && !url.includes("youtu.be"))
      return message.reply("❌ Invalid YouTube URL!");

    const processing = await message.reply("⏳ Preparing download (fast mode + metadata)…");

    const tempId = nanoid();
    const mp3Path = path.join(MP3_DIR, `${tempId}.mp3`);

    try {
      // ---------------------------
      // 1) Metadata (quick)
      // ---------------------------
      const infoJson = await runYtDlp([
        "--print-json",
        "--skip-download",
        "--no-progress",
        "--extractor-args", "youtube:player_client=android",
        url,
      ]);

      let info;
      try {
        info = JSON.parse(infoJson);
      } catch {
        const first = infoJson.split(/\n/).find((x) => x && x.trim());
        info = JSON.parse(first);
      }

      const { title = "Unknown Title", duration = 0, thumbnail = null } = info;

      // ---------------------------
      // 2) Fast MP3 Extraction
      // ---------------------------
      await runYtDlp([
        url,
        "-f", "ba/bestaudio/best",
        "--extract-audio",
        "--audio-format", "mp3",
        "--audio-quality", "0",
        "--concurrent-fragments", "16",
        "--http-chunk-size", "1M",
        "--prefer-ffmpeg",
        "--no-cache-dir",
        "--no-progress",
        "--downloader", "aria2c",
        "--downloader-args", "aria2c: -x 8 -s 8 -k 1M",
        "--extractor-args", "youtube:player_client=android",
        "-o", mp3Path,
      ]);

      if (!fs.existsSync(mp3Path)) throw new Error("MP3 file missing.");

      // ---------------------------
      // 3) Upload
      // ---------------------------
      const catboxURL = await uploadToCatbox(mp3Path);
      if (!catboxURL) {
        try { fs.unlinkSync(mp3Path); } catch {}
        return processing.edit("❌ Upload to Catbox failed!");
      }

      try { fs.unlinkSync(mp3Path); } catch {}

      const embed = new EmbedBuilder()
        .setColor(0x00ff00)
        .setTitle("🎵 MP3 Ready!")
        .setDescription(`**${title}**`)
        .addFields(
          { name: "Duration", value: formatDuration(duration), inline: true },
          { name: "Download", value: catboxURL }
        );

      if (thumbnail) embed.setThumbnail(thumbnail);

      await processing.edit({ content: "", embeds: [embed] });

    } catch (err) {
      console.error("Download error:", err);
      try { if (fs.existsSync(mp3Path)) fs.unlinkSync(mp3Path); } catch {}
      return processing.edit("❌ Error processing video.");
    }
  }
});

// -------------------------------------------
// Start bot
// -------------------------------------------
if (!DISCORD_TOKEN) {
  console.error("❌ Missing DISCORD_TOKEN!");
  process.exit(1);
}

client.login(DISCORD_TOKEN);
