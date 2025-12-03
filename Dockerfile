FROM node:20-bullseye

# Install ffmpeg, aria2, python3-pip for yt-dlp
RUN apt-get update && apt-get install -y ffmpeg aria2 python3-pip && rm -rf /var/lib/apt/lists/*

# Install yt-dlp via pip (keeps binary up-to-date)
RUN pip3 install --no-cache-dir yt-dlp

# Create app dir
WORKDIR /app

# Copy package files and install dependencies
COPY package*.json ./
RUN npm install --production

# Copy the rest of the app
COPY . .

# Create download folder
RUN mkdir -p mp3s

# Start the bot
CMD ["node", "index.js"]
