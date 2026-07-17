# Prompting Service Frontend

This Vite + React + TypeScript application provides a visual interface for the MCP playlist endpoint that lives in `backend/`. It lets you craft prompts, specify playlist metadata, send the request, and inspect the returned track list without touching cURL or Postman.

## Getting Started

```bash
cd frontend
npm install
npm run dev
```

Vite will print the local development URL (default `http://localhost:5173`). The UI expects the backend to be available at `http://localhost:3000/mcp/playlist`.

## Configuration

Use the `VITE_API_BASE_URL` environment variable to point the frontend at a different backend base URL.

```bash
# frontend/.env
VITE_API_BASE_URL="https://your-backend.example.com"
```

If the variable is not provided, the app falls back to `http://localhost:3000`.

## Scripts

| Command         | Description                                    |
| --------------- | ---------------------------------------------- |
| `npm run dev`   | Start the Vite development server.             |
| `npm run build` | Create a production build in `dist/`.          |
| `npm run preview` | Preview the production build locally.        |

## Features

- Prompt builder with quick inspiration chips and track-limit slider.
- Form validation and loading/error states tied to the MCP backend.
- Response inspector with Spotify deep link and track previews.
