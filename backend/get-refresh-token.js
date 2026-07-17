import fetch from "node-fetch";
import dotenv from "dotenv";

dotenv.config();

const code = process.argv[2];

if (!code) {
  console.error("Usage: node get-refresh-token.js <authorization_code>");
  process.exit(1);
}

const clientId = process.env.SPOTIFY_CLIENT_ID;
const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
const redirectUri = "http://127.0.0.1:5173/callback";

const params = new URLSearchParams();
params.append("grant_type", "authorization_code");
params.append("code", code);
params.append("redirect_uri", redirectUri);

const authorization = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");

try {
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${authorization}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: params.toString(),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    console.error(`Error: ${response.status} - ${errorBody}`);
    process.exit(1);
  }

  const data = await response.json();
  
  console.log("\n✅ Success! Here's your refresh token:\n");
  console.log(data.refresh_token);
  console.log("\nAdd this to your .env file as SPOTIFY_REFRESH_TOKEN");
  
} catch (error) {
  console.error("Failed to get refresh token:", error.message);
  process.exit(1);
}
