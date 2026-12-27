This is KRILLPOD, the multiplayer layer on top of krillion.io    
Create a group to compare scores and answers against your friends. Friends' answers only show once you've completed your daily dive       
Check it out at krillion.vercel.app


## Trying things out locally

`npm run dev:mock` runs the real app on made-up data: no keys needed, and nothing reaches the live database, Krillion or PostHog.

- http://localhost:3918 — sign in with any nickname and play. The MOCK menu in the corner restarts the day's dive.
- http://localhost:3918/states — every state of the dive screen, side by side.

Everything is in `mock/`, and none of it ships:

- `data.mjs`: prompts, answers and podmates
- `states.js`: the dive states; a new one is one line
- `backend.mjs`: the stand-in database and Krillion. A query it doesn't know fails with a `[mock]` line in the terminal; add it here
- `server.mjs`: starts it all
