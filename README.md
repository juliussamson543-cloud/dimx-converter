# Discord MP3 Bot (Railway-ready)

This project is an optimized Discord bot that converts YouTube videos to MP3 using **yt-dlp** and **ffmpeg**.
It's packaged with a Dockerfile so it can be deployed on Railway (or any container host).

## Features
- Fast downloads using yt-dlp optimizations
- Metadata preserved (title, duration, thumbnail)
- Uploads output to Catbox
- Express endpoint for uptime checks

## Setup (Railway)
1. Create a Railway project and connect your GitHub repo or upload this ZIP.
2. Add environment variables:
   - `DISCORD_TOKEN` — your bot token
   - `PORT` — optional (default 5000)
3. Railway will detect the Dockerfile and build the container.
4. Deploy and watch logs.

## Local run (requires yt-dlp & ffmpeg)
```bash
pip install yt-dlp
npm install
DISCORD_TOKEN=your_token node index.js
```

## Files included
- `index.js` - main bot
- `Dockerfile` - container with ffmpeg & yt-dlp
- `package.json`
- `.gitignore`

