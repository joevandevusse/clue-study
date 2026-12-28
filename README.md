# clue-study

The web app for studying Jeopardy! clues: timed flashcards by topic, and a Knowledge Map (bubble chart) showing accuracy per topic. Built with React, TypeScript, Vite and D3.

## Running

The app needs [ClueApi](https://github.com/joevandevusse/ClueAPI) running. In one terminal, from the `ClueApi` folder:

```bash
DB_URL=jdbc:postgresql://localhost:5432/jeopardy \
DB_USER=jeopardy_user \
DB_PASSWORD=yourpassword \
mvn compile exec:java -Dexec.mainClass=org.clueapi.ClueApi   # http://localhost:7070
```

ClueApi's README covers the database settings. In a second terminal, from this folder:

```bash
npm install   # first time only
npm run dev   # http://localhost:5173
```

The app calls `http://localhost:7070` by default; set `VITE_API_URL` (for example in `.env.local`) to change that.

## Other commands

```bash
npm run lint
npm run build
```
