#!/bin/bash

# Test the exact tracks endpoint with a sample track list

curl -X POST http://localhost:3000/mcp/playlist/exact-tracks \
  -H "Content-Type: application/json" \
  -d '{
    "trackList": "La Ritournelle - Sébastien Tellier\nMonte Carlo - Saint Privat\nBreathe - Télépopmusik\nClair de Lune - Claude Debussy",
    "playlistName": "Test Exact Match",
    "description": "Testing exact track matching",
    "searchOnly": true
  }'
